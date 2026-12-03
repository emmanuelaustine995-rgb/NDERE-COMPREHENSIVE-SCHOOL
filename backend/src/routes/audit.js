import { Router } from "express";
import { z } from "zod";
import { PrismaClient, UserRole } from "@prisma/client";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const prisma = new PrismaClient();
const leaders = [UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD];

router.get("/", requireAuth, async (req, res, next) => {
  try {
    if (!leaders.includes(req.user.role)) return res.status(403).json({ error: "Only school leadership can view the audit history" });
    const parsed = z.object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(50).default(25),
      action: z.string().trim().max(80).optional(),
      entityType: z.string().trim().max(60).optional()
    }).safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: "Invalid audit history filters" });
    const { page, pageSize, action, entityType } = parsed.data;
    const where = {
      schoolId: req.user.schoolId,
      ...(action ? { action: { contains: action, mode: "insensitive" } } : {}),
      ...(entityType ? { entityType: { equals: entityType, mode: "insensitive" } } : {})
    };
    const [total, entries] = await prisma.$transaction([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize,
        select: {
          id: true, action: true, entityType: true, entityId: true, details: true, createdAt: true,
          user: { select: { firstName: true, lastName: true, role: true } }
        }
      })
    ]);
    return res.json({ entries, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
  } catch (error) { next(error); }
});

export default router;
