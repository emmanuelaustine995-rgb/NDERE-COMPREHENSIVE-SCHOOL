import { Router } from "express";
import { PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";

const router = Router();
const prisma = new PrismaClient();
const leaders = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD);
const audiences = ["ALL", "STAFF", "FAMILIES", "LEADERS"];
router.use(requireAuth);

function visibleAudiences(role) {
  if ([UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER].includes(role)) return audiences;
  if (role === UserRole.PARENT) return ["ALL", "FAMILIES"];
  if ([UserRole.TEACHER, UserRole.CLASS_TEACHER, UserRole.BURSAR, UserRole.LIBRARIAN, UserRole.STOREKEEPER].includes(role)) return ["ALL", "STAFF"];
  return ["ALL"];
}

router.get("/", async (req, res, next) => {
  try {
    const now = new Date();
    const notices = await prisma.schoolNotice.findMany({
      where: {
        schoolId: req.user.schoolId,
        audience: { in: visibleAudiences(req.user.role) },
        publishedAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 100,
      include: { createdBy: { select: { firstName: true, lastName: true } }, classStream: { include: { grade: { select: { name: true } } } } }
    });
    res.json({ notices: notices.map(n => ({ ...n, author: [n.createdBy.firstName, n.createdBy.lastName].join(" "), classStream: n.classStream ? { id: n.classStream.id, label: n.classStream.grade.name + (n.classStream.name && n.classStream.name !== "A" ? " · " + n.classStream.name : "") } : null, createdBy: undefined })) });
  } catch (e) { next(e); }
});

router.post("/", leaders, async (req, res, next) => {
  try {
    const parsed = z.object({
      title: z.string().trim().min(3).max(140),
      body: z.string().trim().min(5).max(5000),
      audience: z.enum(["ALL", "STAFF", "FAMILIES", "LEADERS"]).default("ALL"),
      expiresAt: z.string().datetime().optional()
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Check the notice title, message and expiry date", details: parsed.error.flatten() });
    const d = parsed.data;
    if (d.expiresAt && new Date(d.expiresAt) <= new Date()) return res.status(400).json({ error: "Expiry must be in the future" });
    const notice = await prisma.$transaction(async tx => {
      const created = await tx.schoolNotice.create({
        data: { schoolId: req.user.schoolId, createdById: req.user.id, title: d.title, body: d.body, audience: d.audience, classStreamId: d.classStreamId || null, expiresAt: d.expiresAt ? new Date(d.expiresAt) : null },
        include: { createdBy: { select: { firstName: true, lastName: true } } }
      });
      await tx.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "SCHOOL_NOTICE_PUBLISHED", entityType: "SchoolNotice", entityId: created.id, details: { audience: d.audience, title: d.title } } });
      return created;
    });
    res.status(201).json({ message: "School notice published", notice: { ...notice, author: [notice.createdBy.firstName, notice.createdBy.lastName].join(" "), classStream: notice.classStream ? { id: notice.classStream.id, label: notice.classStream.grade.name + (notice.classStream.name && notice.classStream.name !== "A" ? " · " + notice.classStream.name : "") } : null, createdBy: undefined } });
  } catch (e) { next(e); }
});

router.delete("/:id", leaders, async (req, res, next) => {
  try {
    const existing = await prisma.schoolNotice.findFirst({ where: { id: req.params.id, schoolId: req.user.schoolId }, select: { id: true, title: true } });
    if (!existing) return res.status(404).json({ error: "Notice not found" });
    await prisma.$transaction(async tx => {
      await tx.schoolNotice.delete({ where: { id: existing.id } });
      await tx.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "SCHOOL_NOTICE_DELETED", entityType: "SchoolNotice", entityId: existing.id, details: { title: existing.title } } });
    });
    res.json({ message: "Notice deleted" });
  } catch (e) { next(e); }
});

export default router;
