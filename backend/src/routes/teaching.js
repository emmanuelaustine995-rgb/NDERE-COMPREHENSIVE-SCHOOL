import { Router } from "express";
import { PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { learningAreasForGrade } from "../services/schoolSetup.js";

const router = Router();
const prisma = new PrismaClient();
const leaders = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD);
const teachers = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.TEACHER, UserRole.CLASS_TEACHER);
router.use(requireAuth);

const assignmentInclude = {
  teacherProfile: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true, role: true, isActive: true } } } },
  classStream: { include: { grade: { select: { name: true, level: true } } } },
  subject: { select: { id: true, name: true, code: true } },
  academicYear: { select: { id: true, name: true, isCurrent: true } }
};

router.get("/assignments", leaders, async (req, res, next) => {
  try {
    const academicYearId = String(req.query.academicYearId || "");
    const where = { teacherProfile: { user: { schoolId: req.user.schoolId } }, ...(academicYearId ? { academicYearId } : {}) };
    const [subjectAssignments, classTeachers] = await Promise.all([
      prisma.teacherAssignment.findMany({ where, include: assignmentInclude, orderBy: [{ classStream: { grade: { level: "asc" } } }, { subject: { name: "asc" } }] }),
      prisma.classTeacherAssignment.findMany({ where: { teacherProfile: { user: { schoolId: req.user.schoolId } }, ...(academicYearId ? { academicYearId } : {}) }, include: { teacherProfile: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true, role: true } } } }, classStream: { include: { grade: { select: { name: true, level: true } } } }, academicYear: { select: { id: true, name: true, isCurrent: true } } }, orderBy: [{ classStream: { grade: { level: "asc" } } }] })
    ]);
    res.json({ subjectAssignments, classTeachers });
  } catch (error) { next(error); }
});

router.get("/my-assignments", teachers, async (req, res, next) => {
  try {
    const profile = await prisma.teacherProfile.findUnique({ where: { userId: req.user.id } });
    if (!profile) return res.status(404).json({ error: "Your staff profile is not configured. Contact the school office." });
    const yearId = String(req.query.academicYearId || "");
    const yearFilter = yearId ? { academicYearId: yearId } : { academicYear: { schoolId: req.user.schoolId, isCurrent: true } };
    const [subjectAssignments, classTeachers] = await Promise.all([
      prisma.teacherAssignment.findMany({ where: { teacherProfileId: profile.id, ...yearFilter }, include: assignmentInclude, orderBy: [{ classStream: { grade: { level: "asc" } } }, { subject: { name: "asc" } }] }),
      prisma.classTeacherAssignment.findMany({ where: { teacherProfileId: profile.id, ...yearFilter }, include: { classStream: { include: { grade: { select: { name: true, level: true } } } }, academicYear: { select: { id: true, name: true } } } })
    ]);
    res.json({ subjectAssignments, classTeachers });
  } catch (error) { next(error); }
});

router.post("/assignments", leaders, async (req, res, next) => {
  try {
    const parsed = z.object({ teacherProfileId: z.string().min(1), classStreamId: z.string().min(1), subjectId: z.string().min(1), academicYearId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Select a teacher, class, learning area and academic year." });
    const d = parsed.data;
    const [teacher, stream, subject, year] = await Promise.all([
      prisma.teacherProfile.findFirst({ where: { id: d.teacherProfileId, user: { schoolId: req.user.schoolId, isActive: true, role: { in: [UserRole.TEACHER, UserRole.CLASS_TEACHER] } } } }),
      prisma.classStream.findFirst({ where: { id: d.classStreamId, grade: { schoolId: req.user.schoolId } }, include: { grade: { select: { level: true } } } }),
      prisma.subject.findFirst({ where: { id: d.subjectId, schoolId: req.user.schoolId } }),
      prisma.academicYear.findFirst({ where: { id: d.academicYearId, schoolId: req.user.schoolId } })
    ]);
    if (!teacher || !stream || !subject || !year) return res.status(404).json({ error: "One or more selected records do not belong to this school or are inactive." });
    if (!learningAreasForGrade(stream.grade.level).includes(subject.name)) return res.status(400).json({ error: "That learning area is not part of the selected grade curriculum." });
    const assignment = await prisma.teacherAssignment.create({ data: d, include: assignmentInclude });
    await prisma.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "TEACHER_SUBJECT_ASSIGNED", entityType: "TeacherAssignment", entityId: assignment.id, details: { teacherProfileId: d.teacherProfileId, classStreamId: d.classStreamId, subjectId: d.subjectId, academicYearId: d.academicYearId } } });
    res.status(201).json({ message: "Subject teaching assignment saved.", assignment });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).json({ error: "This teacher already has this subject assignment in the selected class and year." });
    next(error);
  }
});

router.post("/class-teachers", leaders, async (req, res, next) => {
  try {
    const parsed = z.object({ teacherProfileId: z.string().min(1), classStreamId: z.string().min(1), academicYearId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Select a teacher, class and academic year." });
    const d = parsed.data;
    const [teacher, stream, year] = await Promise.all([
      prisma.teacherProfile.findFirst({ where: { id: d.teacherProfileId, user: { schoolId: req.user.schoolId, isActive: true, role: { in: [UserRole.TEACHER, UserRole.CLASS_TEACHER] } } } }),
      prisma.classStream.findFirst({ where: { id: d.classStreamId, grade: { schoolId: req.user.schoolId } } }),
      prisma.academicYear.findFirst({ where: { id: d.academicYearId, schoolId: req.user.schoolId } })
    ]);
    if (!teacher || !stream || !year) return res.status(404).json({ error: "One or more selected records do not belong to this school or are inactive." });
    const existingForTeacher = await prisma.classTeacherAssignment.findMany({ where: { teacherProfileId: d.teacherProfileId, academicYearId: d.academicYearId, classStreamId: { not: d.classStreamId }, teacherProfile: { user: { schoolId: req.user.schoolId } } }, select: { id: true } });
    const alreadyAssignedToThisClass = await prisma.classTeacherAssignment.findFirst({ where: { teacherProfileId: d.teacherProfileId, academicYearId: d.academicYearId, classStreamId: d.classStreamId } });
    if (!alreadyAssignedToThisClass && existingForTeacher.length >= 3) return res.status(409).json({ error: "A teacher can be a class teacher for a maximum of three classes in one academic year. Choose another teacher or remove an existing allocation." });
    const allocation = await prisma.classTeacherAssignment.upsert({
      where: { classStreamId_academicYearId: { classStreamId: d.classStreamId, academicYearId: d.academicYearId } },
      create: d, update: { teacherProfileId: d.teacherProfileId },
      include: { teacherProfile: { include: { user: { select: { firstName: true, lastName: true, role: true } } } }, classStream: { include: { grade: true } }, academicYear: true }
    });
    await prisma.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "CLASS_TEACHER_ALLOCATED", entityType: "ClassTeacherAssignment", entityId: allocation.id, details: { teacherProfileId: d.teacherProfileId, classStreamId: d.classStreamId, academicYearId: d.academicYearId } } });
    res.status(201).json({ message: "Class teacher allocation saved.", allocation });
  } catch (error) { next(error); }
});

export default router;
