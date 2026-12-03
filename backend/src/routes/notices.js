import { Router } from "express";
import { PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { sendSchoolNotifications, sendSchoolEmailNotifications } from "../services/notifications.js";

const router = Router();
const prisma = new PrismaClient();
const leaders = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD);
const audiences = ["ALL", "STAFF", "FAMILIES", "LEADERS"];
router.use(requireAuth);

function visibleAudiences(role) {
  if ([UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD].includes(role)) return audiences;
  if (role === UserRole.PARENT) return ["ALL", "FAMILIES"];
  if ([UserRole.TEACHER, UserRole.CLASS_TEACHER, UserRole.BURSAR, UserRole.LIBRARIAN, UserRole.STOREKEEPER].includes(role)) return ["ALL", "STAFF"];
  return ["ALL"];
}

function noticeView(n) {
  return {
    ...n,
    author: n.createdBy ? [n.createdBy.firstName, n.createdBy.lastName].join(" ") : "School office",
    classStream: n.classStream ? {
      id: n.classStream.id,
      label: n.classStream.grade.name + (n.classStream.name && n.classStream.name !== "A" ? " · " + n.classStream.name : "")
    } : null,
    createdBy: undefined
  };
}

router.get("/", async (req, res, next) => {
  try {
    const now = new Date();
    const isLeader = [UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD].includes(req.user.role);
    let visibleClassIds = [];
    if (isLeader) {
      const streams = await prisma.classStream.findMany({
        where: { grade: { schoolId: req.user.schoolId } }, select: { id: true }
      });
      visibleClassIds = streams.map(x => x.id);
    } else if ([UserRole.TEACHER, UserRole.CLASS_TEACHER].includes(req.user.role)) {
      const profile = await prisma.teacherProfile.findUnique({ where: { userId: req.user.id }, select: { id: true } });
      if (profile) {
        const [subjects, classes] = await Promise.all([
          prisma.teacherAssignment.findMany({
            where: { teacherProfileId: profile.id, academicYear: { schoolId: req.user.schoolId, isCurrent: true } },
            select: { classStreamId: true }
          }),
          prisma.classTeacherAssignment.findMany({
            where: { teacherProfileId: profile.id, academicYear: { schoolId: req.user.schoolId, isCurrent: true } },
            select: { classStreamId: true }
          })
        ]);
        visibleClassIds = [...new Set([...subjects, ...classes].map(x => x.classStreamId))];
      }
    } else if (req.user.role === UserRole.PARENT && req.user.guardianId) {
      const links = await prisma.studentGuardian.findMany({
        where: {
          guardianId: req.user.guardianId,
          student: {
            schoolId: req.user.schoolId,
            enrollments: { some: { status: "ACTIVE", academicYear: { isCurrent: true, schoolId: req.user.schoolId } } }
          }
        },
        select: {
          student: {
            select: {
              enrollments: {
                where: { status: "ACTIVE", academicYear: { isCurrent: true, schoolId: req.user.schoolId } },
                select: { classStreamId: true }
              }
            }
          }
        }
      });
      visibleClassIds = [...new Set(links.flatMap(x => x.student.enrollments.map(e => e.classStreamId)))];
    }

    const notices = await prisma.schoolNotice.findMany({
      where: {
        schoolId: req.user.schoolId,
        audience: { in: visibleAudiences(req.user.role) },
        OR: [
          { classStreamId: null },
          ...(visibleClassIds.length ? [{ classStreamId: { in: visibleClassIds } }] : [])
        ],
        publishedAt: { lte: now },
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }]
      },
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      take: 100,
      include: {
        createdBy: { select: { firstName: true, lastName: true } },
        classStream: { include: { grade: { select: { name: true } } } }
      }
    });
    res.json({ notices: notices.map(noticeView) });
  } catch (e) { next(e); }
});

router.post("/", leaders, async (req, res, next) => {
  try {
    const parsed = z.object({
      title: z.string().trim().min(3).max(140),
      body: z.string().trim().min(5).max(5000),
      audience: z.enum(["ALL", "STAFF", "FAMILIES", "LEADERS"]).default("ALL"),
      classStreamId: z.string().min(1).optional(),
      expiresAt: z.string().datetime().optional()
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Check the notice title, message, audience, class and expiry date", details: parsed.error.flatten() });
    const d = parsed.data;
    if (d.classStreamId) {
      const targetClass = await prisma.classStream.findFirst({
        where: { id: d.classStreamId, grade: { schoolId: req.user.schoolId } }, select: { id: true }
      });
      if (!targetClass) return res.status(404).json({ error: "Selected class was not found in this school." });
    }
    if (d.expiresAt && new Date(d.expiresAt) <= new Date()) return res.status(400).json({ error: "Expiry must be in the future" });

    const notice = await prisma.$transaction(async tx => {
      const created = await tx.schoolNotice.create({
        data: {
          schoolId: req.user.schoolId, createdById: req.user.id,
          title: d.title, body: d.body, audience: d.audience,
          classStreamId: d.classStreamId || null,
          expiresAt: d.expiresAt ? new Date(d.expiresAt) : null
        },
        include: {
          createdBy: { select: { firstName: true, lastName: true } },
          classStream: { include: { grade: { select: { name: true } } } }
        }
      });
      await tx.auditLog.create({
        data: {
          schoolId: req.user.schoolId, userId: req.user.id,
          action: "SCHOOL_NOTICE_PUBLISHED", entityType: "SchoolNotice",
          entityId: created.id, details: { audience: d.audience, classStreamId: d.classStreamId || null, title: d.title }
        }
      });
      return created;
    });
    const phones = [];
    const emails = [];
    if (["ALL", "FAMILIES"].includes(d.audience)) {
      const guardians = await prisma.guardian.findMany({
        where: {
          students: {
            some: {
              student: {
                schoolId: req.user.schoolId,
                ...(d.classStreamId
                  ? { enrollments: { some: { classStreamId: d.classStreamId, status: "ACTIVE" } } }
                  : { isActive: true })
              }
            }
          }
        },
        select: { phone: true, email: true, firstName: true, lastName: true }
      });
      phones.push(...guardians.map(x => x.phone));
      emails.push(...guardians.filter(x => x.email).map(x => ({ email: x.email, name: x.firstName + " " + x.lastName })));
    }
    if (["ALL", "STAFF"].includes(d.audience)) {
      const staff = await prisma.user.findMany({ where: { schoolId: req.user.schoolId, phone: { not: null }, role: { notIn: [UserRole.PARENT, UserRole.STUDENT, UserRole.PLATFORM_ADMIN] } }, select: { phone: true, email: true, firstName: true, lastName: true } });
      phones.push(...staff.map(x => x.phone));
      emails.push(...staff.filter(x => x.email).map(x => ({ email: x.email, name: x.firstName + " " + x.lastName })));
    }
    if (d.audience === "LEADERS") {
      const leadership = await prisma.user.findMany({ where: { schoolId: req.user.schoolId, phone: { not: null }, role: { in: [UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD] } }, select: { phone: true, email: true, firstName: true, lastName: true } });
      phones.push(...leadership.map(x => x.phone));
      emails.push(...leadership.filter(x => x.email).map(x => ({ email: x.email, name: x.firstName + " " + x.lastName })));
    }
    const classLabel = notice.classStream ? notice.classStream.grade.name + " " + notice.classStream.name : "School-wide";
    const message = "NDERE COMPREHENSIVE SCHOOL: " + classLabel + " NOTICE: " + d.title + ". " + d.body;
    const [mobileDelivery, emailDelivery] = await Promise.all([
      sendSchoolNotifications(phones, message),
      sendSchoolEmailNotifications(emails, "NDERE School notice: " + d.title, message)
    ]);
    res.status(201).json({
      message: "Notice published. Check the channel results before assuming delivery.",
      notice: noticeView(notice),
      delivery: {
        sms: (mobileDelivery.results || []).flatMap(x => x.results || []).filter(x => x.channel === "sms"),
        whatsapp: (mobileDelivery.results || []).flatMap(x => x.results || []).filter(x => x.channel === "whatsapp"),
        email: emailDelivery.results
      }
    });
  } catch (e) { next(e); }
});

router.delete("/:id", leaders, async (req, res, next) => {
  try {
    const existing = await prisma.schoolNotice.findFirst({
      where: { id: req.params.id, schoolId: req.user.schoolId },
      select: { id: true, title: true }
    });
    if (!existing) return res.status(404).json({ error: "Notice not found" });
    await prisma.$transaction(async tx => {
      await tx.schoolNotice.delete({ where: { id: existing.id } });
      await tx.auditLog.create({
        data: {
          schoolId: req.user.schoolId, userId: req.user.id,
          action: "SCHOOL_NOTICE_DELETED", entityType: "SchoolNotice",
          entityId: existing.id, details: { title: existing.title }
        }
      });
    });
    res.json({ message: "Notice deleted" });
  } catch (e) { next(e); }
});

export default router;
