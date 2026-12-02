import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";

const router = Router();
const prisma = new PrismaClient();
const managers = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER);
const staffRoles = [UserRole.DEPUTY_HEADTEACHER, UserRole.HOD, UserRole.BURSAR, UserRole.TEACHER, UserRole.CLASS_TEACHER, UserRole.LIBRARIAN, UserRole.STOREKEEPER];

const createSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).transform(v => v.toLowerCase()),
  phone: z.string().trim().max(25).optional(),
  staffNumber: z.string().trim().max(40).optional(),
  qualification: z.string().trim().max(160).optional(),
  role: z.enum(["DEPUTY_HEADTEACHER", "HOD", "BURSAR", "TEACHER", "CLASS_TEACHER", "LIBRARIAN", "STOREKEEPER"])
});

router.use(requireAuth);

router.get("/", managers, async (req, res, next) => {
  try {
    const staff = await prisma.user.findMany({
      where: { schoolId: req.user.schoolId, role: { in: staffRoles } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: {
        id: true, firstName: true, lastName: true, email: true, phone: true,
        role: true, isActive: true, createdAt: true,
        teacherProfile: { select: { id: true, staffNumber: true, qualification: true } }
      }
    });
    res.json({ staff });
  } catch (error) { next(error); }
});

router.post("/", managers, async (req, res, next) => {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Please check the staff details", details: parsed.error.flatten() });
    const data = parsed.data;
    const temporaryPassword = randomBytes(15).toString("base64url");
    const result = await prisma.$transaction(async tx => {
      const user = await tx.user.create({
        data: {
          schoolId: req.user.schoolId, firstName: data.firstName, lastName: data.lastName,
          email: data.email, phone: data.phone || null,
          passwordHash: await bcrypt.hash(temporaryPassword, 12),
          role: data.role,
          teacherProfile: { create: { staffNumber: data.staffNumber || null, qualification: data.qualification || null } }
        },
        select: { id: true, firstName: true, lastName: true, email: true, phone: true, role: true, isActive: true }
      });
      await tx.auditLog.create({
        data: { schoolId: req.user.schoolId, userId: req.user.id, action: "STAFF_ACCOUNT_CREATED", entityType: "User", entityId: user.id, details: { role: user.role } }
      });
      return user;
    });
    res.status(201).json({
      message: "Staff account created. Share the temporary password privately; it is shown only once.",
      staff: result, temporaryPassword
    });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).json({ error: "That email, phone number or staff number is already registered" });
    next(error);
  }
});

export default router;
