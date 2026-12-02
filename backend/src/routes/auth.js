import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { PrismaClient, UserRole } from "@prisma/client";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const prisma = new PrismaClient();
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many login attempts. Please try again later." } });

const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  password: z.string().min(1).max(128)
});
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
        select: { id: true, schoolId: true, email: true, firstName: true, lastName: true, role: true }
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

router.post("/login", loginLimit, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password" });
    const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (!user || !user.isActive || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return res.status(401).json({ error: "Invalid email or password" });
    const safeUser = { id: user.id, schoolId: user.schoolId, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role };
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
