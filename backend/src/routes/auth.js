import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { PrismaClient, UserRole } from "@prisma/client";
import { requireAuth } from "../middleware/auth.js";
import { sendBrevoEmail } from "../services/email.js";

const router = Router();
const prisma = new PrismaClient();
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many login attempts. Please try again later." } });

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(254).optional(),
  email: z.string().trim().max(254).optional(),
  password: z.string().min(1).max(128)
}).refine(v => Boolean(v.identifier || v.email), { message: "Enter your username or email address" });
const bootstrapSchema = z.object({
  schoolName: z.string().trim().min(3).max(160),
  county: z.string().trim().max(100).optional(),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  phone: z.string().trim().max(25).optional(),
  password: z.string().min(12).max(128)
});

function issueToken(user) {
  return jwt.sign({ schoolId: user.schoolId, role: user.role }, process.env.SESSION_SECRET, {
    subject: user.id, expiresIn: "8h", issuer: "ndere-school-api", audience: "ndere-school-web"
  });
}

router.post("/bootstrap", async (req, res, next) => {
  try {
    const secret = process.env.BOOTSTRAP_SECRET;
    if (!secret || req.get("x-bootstrap-secret") !== secret) return res.status(404).json({ error: "Setup endpoint unavailable" });
    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Please check the setup details", details: parsed.error.flatten() });
    const data = parsed.data;
    const result = await prisma.$transaction(async tx => {
      if (await tx.user.count() > 0) return null;
      const school = await tx.school.create({ data: { name: data.schoolName, county: data.county || null } });
      const user = await tx.user.create({
        data: { schoolId: school.id, email: data.email, phone: data.phone || null, passwordHash: await bcrypt.hash(data.password, 12), firstName: data.firstName, lastName: data.lastName, role: UserRole.HEADTEACHER },
        select: { id: true, schoolId: true, email: true, username: true, firstName: true, lastName: true, role: true }
      });
      await tx.auditLog.create({ data: { schoolId: school.id, userId: user.id, action: "INITIAL_SCHOOL_SETUP", entityType: "School", entityId: school.id } });
      return { school, user };
    }, { isolationLevel: "Serializable" });
    if (!result) return res.status(409).json({ error: "Initial setup has already been completed" });
    return res.status(201).json({ message: "School administrator created. You can now sign in.", school: { id: result.school.id, name: result.school.name }, administrator: result.user });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).json({ error: "That email or phone number is already registered" });
    if (error.code === "P2034") return res.status(409).json({ error: "Setup is already being completed. Please retry once." });
    next(error);
  }
});


const guardianInviteLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
router.post("/guardian-invitations", requireAuth, async (req,res,next)=>{
 try {
  if (![UserRole.HEADTEACHER,UserRole.DEPUTY_HEADTEACHER,UserRole.HOD].includes(req.user.role)) return res.status(403).json({error:"Only school administrators can invite a guardian"});
  const parsed=z.object({guardianId:z.string().min(1)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:"Select a valid guardian record"});
  const guardian=await prisma.guardian.findFirst({where:{id:parsed.data.guardianId,students:{some:{student:{schoolId:req.user.schoolId}}}},include:{user:{select:{id:true}}}});
  if(!guardian)return res.status(404).json({error:"Guardian is not linked to a learner in this school"});
  if(guardian.user.length>0)return res.status(409).json({error:"This guardian already has a portal account"});
  if(!guardian.email)return res.status(400).json({error:"Add and verify the guardian's email address before sending an account invitation"});
  const rawToken=randomBytes(32).toString("base64url");
  const tokenHash=createHash("sha256").update(rawToken).digest("hex");
  const expiresAt=new Date(Date.now()+48*60*60*1000);
  const invite=await prisma.$transaction(async tx=>{
   await tx.guardianInvite.updateMany({where:{guardianId:guardian.id,schoolId:req.user.schoolId,usedAt:null,revokedAt:null},data:{revokedAt:new Date()}});
   const created=await tx.guardianInvite.create({data:{schoolId:req.user.schoolId,guardianId:guardian.id,createdByUserId:req.user.id,tokenHash,expiresAt}});
   await tx.auditLog.create({data:{schoolId:req.user.schoolId,userId:req.user.id,action:"GUARDIAN_PORTAL_INVITATION_CREATED",entityType:"GuardianInvite",entityId:created.id}});
   return created;
  });
  res.status(201).json({message:"Guardian invitation created. Share this one-time link privately with the verified guardian.",invite:{id:invite.id,token:rawToken,inviteUrl:`${(process.env.FRONTEND_URL||"")}/#guardianInvite=${encodeURIComponent(rawToken)}`,expiresAt,guardian:{firstName:guardian.firstName,lastName:guardian.lastName,email:guardian.email}}});
 } catch(e){next(e);}
});
router.post("/guardian-invitations/accept", guardianInviteLimit, async(req,res,next)=>{
 try {
  const parsed=z.object({token:z.string().min(30).max(200),password:z.string().min(12).max(128)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:"The invitation or password is invalid. Use a password of at least 12 characters."});
  const tokenHash=createHash("sha256").update(parsed.data.token).digest("hex");
  const now=new Date();
  const invite=await prisma.guardianInvite.findFirst({where:{tokenHash,usedAt:null,revokedAt:null,expiresAt:{gt:now}},include:{guardian:true,school:true}});
  if(!invite)return res.status(400).json({error:"This invitation is invalid, expired or already used. Ask the school for a new invitation."});
  const linkedUser=await prisma.user.findFirst({where:{guardianId:invite.guardianId},select:{id:true}});
  if(linkedUser)return res.status(409).json({error:"A portal account already exists for this guardian"});
  const email=invite.guardian.email?.trim().toLowerCase();
  if(!email)return res.status(400).json({error:"The school must add a verified email address before this invitation can be accepted"});
  const passwordHash=await bcrypt.hash(parsed.data.password,12);
  const result=await prisma.$transaction(async tx=>{
   const claimed=await tx.guardianInvite.updateMany({where:{id:invite.id,usedAt:null,revokedAt:null,expiresAt:{gt:now}},data:{usedAt:now}});
   if(claimed.count!==1)throw Object.assign(new Error("This invitation has already been used or expired"),{status:409});
   const user=await tx.user.create({data:{schoolId:invite.schoolId,guardianId:invite.guardianId,email,passwordHash,firstName:invite.guardian.firstName,lastName:invite.guardian.lastName,role:UserRole.PARENT},select:{id:true,schoolId:true,guardianId:true,email:true,firstName:true,lastName:true,role:true}});
   await tx.auditLog.create({data:{schoolId:invite.schoolId,userId:user.id,action:"GUARDIAN_PORTAL_ACCOUNT_ACTIVATED",entityType:"User",entityId:user.id}});
   return user;
  },{isolationLevel:"Serializable"});
  res.status(201).json({message:"Guardian portal account activated",token:issueToken(result),expiresIn:28800,user:result});
 }catch(e){
  if(e.code==="P2002")return res.status(409).json({error:"An account already uses this email address"});
  if(e.code==="P2034"||e.status)return res.status(e.status||409).json({error:e.message||"Invitation is already being accepted"});
  next(e);
 }
});


const staffActivationLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
router.post("/staff-invitations/accept", staffActivationLimit, async (req, res, next) => {
  try {
    const parsed = z.object({ token: z.string().min(30).max(200), password: z.string().min(12).max(128) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Use a valid invitation and a password of at least 12 characters." });
    const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
    const now = new Date();
    const invite = await prisma.staffActivationToken.findFirst({ where: { tokenHash, usedAt: null, expiresAt: { gt: now } }, include: { user: true } });
    if (!invite || invite.user.isActive) return res.status(400).json({ error: "This staff invitation is invalid, expired or already used. Ask the school office for a new invitation." });
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const activated = await prisma.$transaction(async tx => {
      const claimed = await tx.staffActivationToken.updateMany({ where: { id: invite.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
      if (claimed.count !== 1) throw Object.assign(new Error("This invitation has already been used or expired"), { status: 409 });
      const user = await tx.user.update({ where: { id: invite.userId }, data: { passwordHash, isActive: true }, select: { id: true, schoolId: true, email: true, username: true, firstName: true, lastName: true, role: true } });
      await tx.auditLog.create({ data: { schoolId: user.schoolId, userId: user.id, action: "STAFF_ACCOUNT_ACTIVATED", entityType: "User", entityId: user.id } });
      return user;
    }, { isolationLevel: "Serializable" });
    return res.status(200).json({ message: "Your staff account is active.", token: issueToken(activated), expiresIn: 28800, user: activated });
  } catch (error) {
    if (error.code === "P2034" || error.status) return res.status(error.status || 409).json({ error: error.message || "Invitation is already being accepted" });
    next(error);
  }
});


const passwordResetLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false });
router.post("/password-reset/request", passwordResetLimit, async (req, res, next) => {
  try {
    const parsed = z.object({ email: z.string().trim().email().max(254) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid email address." });
    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findFirst({ where: { email, isActive: true }, select: { id: true, schoolId: true, firstName: true, lastName: true, email: true } });
    // Always return the same response so the endpoint cannot be used to discover registered email addresses.
    if (user) {
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await prisma.$transaction(async tx => {
        await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
        await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt } });
        await tx.auditLog.create({ data: { schoolId: user.schoolId, userId: user.id, action: "PASSWORD_RESET_REQUESTED", entityType: "User", entityId: user.id } });
      });
      const baseUrl = (process.env.FRONTEND_URL || "https://nderecomprehensive.name.ng").replace(/\/$/, "");
      const resetUrl = baseUrl + "/#resetPassword=" + encodeURIComponent(rawToken);
      await sendBrevoEmail({
        to: user.email,
        name: user.firstName + " " + user.lastName,
        subject: "Reset your NDERE school portal password",
        textContent: "A password reset was requested for your NDERE school portal account. Open this link within 30 minutes to choose a new password: " + resetUrl + "\n\nIf you did not request this, you can ignore this email.",
        htmlContent: '<p>Hello ' + user.firstName.replace(/[&<>"]/g, "") + ',</p><p>A password reset was requested for your NDERE school portal account.</p><p><a href="' + resetUrl + '">Reset my password</a></p><p>This link expires in 30 minutes and can only be used once. If you did not request this, ignore this email.</p>'
      });
    }
    return res.json({ message: "If an active account uses that email address, a password reset link has been sent. Please check your inbox and spam folder." });
  } catch (error) { next(error); }
});

router.post("/password-reset/complete", passwordResetLimit, async (req, res, next) => {
  try {
    const parsed = z.object({ token: z.string().min(30).max(200), newPassword: z.string().min(12).max(128) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "The reset link or new password is invalid. Use at least 12 characters." });
    const now = new Date();
    const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
    const reset = await prisma.passwordResetToken.findFirst({ where: { tokenHash, usedAt: null, expiresAt: { gt: now } }, include: { user: true } });
    if (!reset || !reset.user.isActive) return res.status(400).json({ error: "This password reset link is invalid, expired or already used. Request a new link." });
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await prisma.$transaction(async tx => {
      const claimed = await tx.passwordResetToken.updateMany({ where: { id: reset.id, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
      if (claimed.count !== 1) throw Object.assign(new Error("This password reset link has already been used or expired. Request a new link."), { status: 409 });
      await tx.user.update({ where: { id: reset.userId }, data: { passwordHash } });
      await tx.passwordResetToken.updateMany({ where: { userId: reset.userId, usedAt: null }, data: { usedAt: now } });
      await tx.auditLog.create({ data: { schoolId: reset.user.schoolId, userId: reset.userId, action: "PASSWORD_RESET_COMPLETED", entityType: "User", entityId: reset.userId } });
    }, { isolationLevel: "Serializable" });
    return res.json({ message: "Your password has been reset. You can now sign in with your new password." });
  } catch (error) {
    if (error.code === "P2034" || error.status) return res.status(error.status || 409).json({ error: error.message || "Please request a new reset link." });
    next(error);
  }
});

router.post("/login", loginLimit, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password" });
    const identifier = (parsed.data.identifier || parsed.data.email || "").trim().toLowerCase();
    const user = await prisma.user.findFirst({ where: { OR: [{ username: identifier }, { email: identifier }] } });
    if (!user || !user.isActive || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return res.status(401).json({ error: "Invalid username/email or password" });
    const safeUser = { id: user.id, schoolId: user.schoolId, email: user.email, username: user.username, firstName: user.firstName, lastName: user.lastName, role: user.role };
    return res.json({ token: issueToken(user), expiresIn: 28800, user: safeUser });
  } catch (error) { next(error); }
});

router.post("/change-password", requireAuth, async (req, res, next) => {
  try {
    const parsed = z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(12).max(128) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "New password must be at least 12 characters" });
    const user = await prisma.user.findFirst({ where: { id: req.user.id, schoolId: req.user.schoolId, isActive: true } });
    if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) return res.status(401).json({ error: "Current password is incorrect" });
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12) } });
    await prisma.auditLog.create({ data: { schoolId: user.schoolId, userId: user.id, action: "PASSWORD_CHANGED", entityType: "User", entityId: user.id } });
    return res.json({ message: "Password updated successfully" });
  } catch (error) { next(error); }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findFirst({
      where: { id: req.user.id, schoolId: req.user.schoolId, isActive: true },
      select: { id: true, schoolId: true, email: true, firstName: true, lastName: true, role: true }
    });
    if (!user) return res.status(401).json({ error: "Account is unavailable" });
    const school = await prisma.school.findUnique({ where: { id: user.schoolId }, select: { id: true, name: true, county: true } });
    return res.json({ user, school });
  } catch (error) { next(error); }
});

export default router;
