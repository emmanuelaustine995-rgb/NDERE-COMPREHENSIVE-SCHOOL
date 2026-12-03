import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { sendBrevoEmail } from "../services/email.js";
import { sendSchoolNotification } from "../services/notifications.js";

const router = Router();
const prisma = new PrismaClient();
const managers = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD);
const staffRoles = [UserRole.DEPUTY_HEADTEACHER, UserRole.HOD, UserRole.BURSAR, UserRole.TEACHER, UserRole.CLASS_TEACHER, UserRole.LIBRARIAN, UserRole.STOREKEEPER];

const createSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  phone: z.string().trim().min(7).max(25),
  staffNumber: z.string().trim().max(40).optional(),
  qualification: z.string().trim().max(160).optional(),
  role: z.enum(["DEPUTY_HEADTEACHER", "HOD", "BURSAR", "TEACHER", "CLASS_TEACHER", "LIBRARIAN", "STOREKEEPER"])
});

function usernameBase(firstName, lastName) {
  const clean = value => value.normalize("NFKD").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  return (clean(firstName) + clean(lastName)).slice(0, 28) || "staffmember";
}

router.use(requireAuth);

router.get("/", managers, async (req, res, next) => {
  try {
    const staff = await prisma.user.findMany({
      where: { schoolId: req.user.schoolId, role: { in: staffRoles } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true, email: true, username: true, phone: true, role: true, isActive: true, createdAt: true,
        teacherProfile: { select: { id: true, staffNumber: true, qualification: true } } }
    });
    res.json({ staff });
  } catch (error) { next(error); }
});


function mayManageTarget(actorRole, targetRole) {
  if ([UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER].includes(actorRole)) return staffRoles.includes(targetRole);
  return actorRole === UserRole.HOD && [UserRole.TEACHER, UserRole.CLASS_TEACHER].includes(targetRole);
}

router.post("/:id/password-reset", managers, async (req, res, next) => {
  try {
    const target = await prisma.user.findFirst({
      where: { id: req.params.id, schoolId: req.user.schoolId, role: { in: staffRoles } },
      select: { id: true, schoolId: true, firstName: true, lastName: true, email: true, phone: true, role: true, isActive: true }
    });
    if (!target || !mayManageTarget(req.user.role, target.role)) return res.status(404).json({ error: "Staff account not found or you do not have permission to manage it." });
    if (!target.isActive) return res.status(409).json({ error: "This account has not been activated. Resend its activation invitation instead." });
    if (!target.email && !target.phone) return res.status(400).json({ error: "This staff account has no registered email address or phone number." });

    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);
    await prisma.$transaction(async tx => {
      await tx.passwordResetToken.updateMany({ where: { userId: target.id, usedAt: null }, data: { usedAt: now } });
      await tx.passwordResetToken.create({ data: { userId: target.id, tokenHash, expiresAt } });
      await tx.auditLog.create({ data: { schoolId: target.schoolId, userId: req.user.id, action: "ADMIN_PASSWORD_RESET_INITIATED", entityType: "User", entityId: target.id, details: { targetRole: target.role } } });
    });
    const baseUrl = (process.env.FRONTEND_URL || "https://nderecomprehensive.name.ng").replace(/\/$/, "");
    const resetUrl = baseUrl + "/#resetPassword=" + encodeURIComponent(rawToken);
    const fullName = target.firstName + " " + target.lastName;
    const message = "NDERE COMPREHENSIVE SCHOOL password recovery. Hello " + fullName + ". A school administrator has initiated a password reset for your account. Create a new password using this private link within 30 minutes: " + resetUrl + ". If you did not expect this, contact the school office.";
    const deliveries = await Promise.allSettled([
      target.email ? sendBrevoEmail({
        to: target.email, name: fullName, subject: "NDERE school portal password reset",
        textContent: message,
        htmlContent: "<p>Hello " + fullName.replace(/[&<>"]/g, "") + ",</p><p>A school administrator has initiated a password reset for your account.</p><p><a href=\"" + resetUrl + "\">Create a new password</a></p><p>This private link expires in 30 minutes and can only be used once. If you did not expect this, contact the school office.</p>"
      }) : Promise.resolve({ skipped: true }),
      target.phone ? sendSchoolNotification(target.phone, message) : Promise.resolve({ skipped: true })
    ]);
    const email = deliveries[0].status === "fulfilled" && !deliveries[0].value?.skipped
      ? { ok: true } : { ok: false };
    const mobileValue = deliveries[1].status === "fulfilled" ? deliveries[1].value : null;
    const mobile = mobileValue?.results
      ? { ok: mobileValue.results.some(item => item.ok), results: mobileValue.results }
      : { ok: false, skipped: true };
    if (!email.ok && !mobile.ok) {
      await prisma.passwordResetToken.updateMany({ where: { userId: target.id, tokenHash, usedAt: null }, data: { usedAt: new Date() } });
      return res.status(502).json({ error: "The recovery link could not be delivered. Check the staff contact details and messaging configuration, then try again." });
    }
    return res.json({ message: "A one-time password recovery link was sent to the staff member. The administrator cannot view or choose their new password.", delivery: { email, mobile }, expiresAt });
  } catch (error) { next(error); }
});

router.post("/:id/resend-invitation", managers, async (req, res, next) => {
  try {
    const target = await prisma.user.findFirst({
      where: { id: req.params.id, schoolId: req.user.schoolId, role: { in: staffRoles } },
      select: { id: true, schoolId: true, firstName: true, lastName: true, email: true, phone: true, username: true, role: true, isActive: true }
    });
    if (!target || !mayManageTarget(req.user.role, target.role)) return res.status(404).json({ error: "Staff account not found or you do not have permission to manage it." });
    if (target.isActive) return res.status(409).json({ error: "This account is already active. Use password reset instead." });
    if (!target.email && !target.phone) return res.status(400).json({ error: "This staff account has no registered email address or phone number." });

    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    await prisma.$transaction(async tx => {
      await tx.staffActivationToken.updateMany({ where: { userId: target.id, usedAt: null }, data: { usedAt: now } });
      await tx.staffActivationToken.create({ data: { userId: target.id, tokenHash, expiresAt } });
      await tx.auditLog.create({ data: { schoolId: target.schoolId, userId: req.user.id, action: "STAFF_ACTIVATION_INVITATION_RESENT", entityType: "User", entityId: target.id, details: { targetRole: target.role } } });
    });
    const baseUrl = (process.env.FRONTEND_URL || "https://nderecomprehensive.name.ng").split(",")[0].trim().replace(/\/$/, "");
    const activationUrl = baseUrl + "/#staffInvite=" + encodeURIComponent(rawToken);
    const fullName = target.firstName + " " + target.lastName;
    const message = "NDERE COMPREHENSIVE SCHOOL staff invitation. Hello " + fullName + ". Your login username is " + target.username + ". Activate your account and create your password using this private link within 48 hours: " + activationUrl;
    const deliveries = await Promise.allSettled([
      target.email ? sendBrevoEmail({
        to: target.email, name: fullName, subject: "Your NDERE school staff account invitation",
        textContent: message,
        htmlContent: "<p>Hello " + fullName.replace(/[&<>"]/g, "") + ",</p><p>Your NDERE login username is <strong>" + target.username + "</strong>.</p><p><a href=\"" + activationUrl + "\">Activate your staff account and create your password</a></p><p>This private link expires in 48 hours and can only be used once.</p>"
      }) : Promise.resolve({ skipped: true }),
      target.phone ? sendSchoolNotification(target.phone, message) : Promise.resolve({ skipped: true })
    ]);
    const email = deliveries[0].status === "fulfilled" && !deliveries[0].value?.skipped ? { ok: true } : { ok: false };
    const mobileValue = deliveries[1].status === "fulfilled" ? deliveries[1].value : null;
    const mobile = mobileValue?.results
      ? { ok: mobileValue.results.some(item => item.ok), results: mobileValue.results }
      : { ok: false, skipped: true };
    if (!email.ok && !mobile.ok) {
      await prisma.staffActivationToken.updateMany({ where: { userId: target.id, tokenHash, usedAt: null }, data: { usedAt: new Date() } });
      return res.status(502).json({ error: "The activation invitation could not be delivered. Check the staff contact details and messaging configuration, then try again." });
    }
    return res.json({ message: "A new activation invitation was sent. The previous invitation has been invalidated.", delivery: { email, mobile }, expiresAt });
  } catch (error) { next(error); }
});

router.post("/", managers, async (req, res, next) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Please check the staff details", details: parsed.error.flatten() });
    const data = parsed.data;
    if (req.user.role === UserRole.HOD && ![UserRole.TEACHER, UserRole.CLASS_TEACHER].includes(data.role)) return res.status(403).json({ error: "HOD accounts can invite teachers and class teachers only." });
    const base = usernameBase(data.firstName, data.lastName);
    let username = base + "@ndere.co.ke";
    for (let suffix = 2; await prisma.user.findUnique({ where: { username } }); suffix++) {
      username = base + suffix + "@ndere.co.ke";
      if (suffix > 10000) throw new Error("Could not generate a unique staff username");
    }
    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const frontend = (process.env.FRONTEND_URL || process.env.FRONTEND_ORIGIN || "").split(",")[0].trim().replace(/\/$/, "");
    if (!frontend) return res.status(503).json({ error: "FRONTEND_URL is not configured on the backend. Staff invitation was not created." });
    const activationUrl = frontend + "/#staffInvite=" + encodeURIComponent(rawToken);
    const displayName = data.firstName + " " + data.lastName;
    const message = "NDERE COMPREHENSIVE SCHOOL staff invitation\nHello " + displayName + ". Your login username is " + username + ". Activate your account and create your password using this secure link (expires in 48 hours): " + activationUrl;
    const result = await prisma.$transaction(async tx => {
      const user = await tx.user.create({
        data: { schoolId: req.user.schoolId, firstName: data.firstName, lastName: data.lastName, email: data.email, username, phone: data.phone || null,
          passwordHash: "PENDING_ACTIVATION_" + randomBytes(24).toString("hex"), isActive: false, role: data.role,
          teacherProfile: { create: { staffNumber: data.staffNumber || null, qualification: data.qualification || null } } },
        select: { id: true, firstName: true, lastName: true, email: true, username: true, phone: true, role: true, isActive: true }
      });
      await tx.staffActivationToken.create({ data: { userId: user.id, tokenHash, expiresAt } });
      await tx.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "STAFF_ACCOUNT_INVITED", entityType: "User", entityId: user.id, details: { role: user.role } } });
      return user;
    });
    const deliveries = await Promise.allSettled([
      sendBrevoEmail({
        to: data.email, name: displayName, subject: "Your NDERE school staff account",
        textContent: "Hello " + displayName + ". Your NDERE login username is " + username + ". Activate your account and create your password here: " + activationUrl + ". This link expires in 48 hours. If you did not expect this invitation, contact the school office.",
        htmlContent: "<p>Hello " + displayName.replace(/[&<>"]/g, "") + ",</p><p>Your NDERE school login username is:</p><p><strong>" + username + "</strong></p><p><a href=\"" + activationUrl + "\">Activate your staff account and create your password</a></p><p>This secure link expires in 48 hours and can only be used once.</p><p>If you did not expect this invitation, contact the school office.</p>"
      }),
      data.phone ? sendSchoolNotification(data.phone, message) : Promise.resolve({ skipped: true, reason: "no_phone_number" })
    ]);
    const emailDelivery = deliveries[0].status === "fulfilled"
      ? { ok: true, messageId: deliveries[0].value.messageId || null }
      : { ok: false };
    const mobileDelivery = deliveries[1].status === "fulfilled"
      ? deliveries[1].value
      : { ok: false };
    if (!emailDelivery.ok) console.error("[staff] Brevo invitation email failed; account remains inactive");
    return res.status(201).json({
      message: "Staff account created. Delivery results are shown for each configured channel; the account stays inactive until the staff member uses the one-time link and creates a password.",
      staff: result, delivery: { email: emailDelivery, mobile: mobileDelivery }
    });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).json({ error: "That email, phone number, username or staff number is already registered" });
    next(error);
  }
});

export default router;
