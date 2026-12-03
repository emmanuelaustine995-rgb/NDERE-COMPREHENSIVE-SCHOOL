import { Router } from "express";
import { PrismaClient, UserRole } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";

const router = Router();
const prisma = new PrismaClient();
const leaders = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD);
router.use(requireAuth, leaders);

router.get("/", async (req, res, next) => {
  try {
    const year = await prisma.academicYear.findFirst({
      where: { schoolId: req.user.schoolId, isCurrent: true },
      select: { id: true, name: true }
    });
    if (!year) return res.status(409).json({ error: "The current academic year is not configured." });
    const appointments = await prisma.studentLeadership.findMany({
      where: { schoolId: req.user.schoolId, academicYearId: year.id, isActive: true },
      include: {
        student: {
          select: {
            id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true,
            enrollments: {
              where: { status: "ACTIVE", academicYearId: year.id },
              take: 1,
              include: { classStream: { include: { grade: { select: { name: true, level: true } } } } }
            }
          }
        }
      },
      orderBy: [{ position: "asc" }, { student: { lastName: "asc" } }]
    });
    res.json({ academicYear: year, appointments });
  } catch (error) { next(error); }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = z.object({
      admissionNumber: z.string().trim().min(1).max(30),
      position: z.string().trim().min(2).max(80)
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Enter admission number and leadership position." });

    const year = await prisma.academicYear.findFirst({
      where: { schoolId: req.user.schoolId, isCurrent: true },
      select: { id: true }
    });
    if (!year) return res.status(409).json({ error: "The current academic year is not configured." });

    const student = await prisma.student.findFirst({
      where: {
        schoolId: req.user.schoolId,
        admissionNumber: parsed.data.admissionNumber,
        isActive: true,
        enrollments: { some: { status: "ACTIVE", academicYearId: year.id } }
      },
      select: { id: true, admissionNumber: true, firstName: true, lastName: true }
    });
    if (!student) return res.status(404).json({ error: "No active learner matches that admission number in this school year." });

    const appointment = await prisma.studentLeadership.create({
      data: {
        schoolId: req.user.schoolId,
        studentId: student.id,
        academicYearId: year.id,
        position: parsed.data.position
      },
      include: { student: { select: { admissionNumber: true, firstName: true, lastName: true } } }
    });
    await prisma.auditLog.create({
      data: {
        schoolId: req.user.schoolId, userId: req.user.id,
        action: "STUDENT_LEADER_APPOINTED", entityType: "StudentLeadership",
        entityId: appointment.id,
        details: { admissionNumber: student.admissionNumber, position: appointment.position }
      }
    });
    res.status(201).json({ message: "Student leader appointed.", appointment });
  } catch (error) {
    if (error.code === "P2002") return res.status(409).json({ error: "This learner already has this leadership position for the current year." });
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const appointment = await prisma.studentLeadership.findFirst({
      where: { id: req.params.id, schoolId: req.user.schoolId, isActive: true }
    });
    if (!appointment) return res.status(404).json({ error: "Student leadership appointment not found." });
    await prisma.studentLeadership.update({ where: { id: appointment.id }, data: { isActive: false } });
    await prisma.auditLog.create({
      data: {
        schoolId: req.user.schoolId, userId: req.user.id,
        action: "STUDENT_LEADER_APPOINTMENT_ENDED", entityType: "StudentLeadership",
        entityId: appointment.id,
        details: { position: appointment.position }
      }
    });
    res.json({ message: "Leadership appointment ended. Learner records remain unchanged." });
  } catch (error) { next(error); }
});

export default router;
