import { Router } from "express";
import { PrismaClient, UserRole, LearnerReportStatus } from "@prisma/client";
import { z } from "zod";
import { requireAuth, allowRoles } from "../middleware/auth.js";
import { learningAreasForGrade } from "../services/schoolSetup.js";
import { sendSchoolNotifications, sendSchoolSmsNotification } from "../services/notifications.js";

const router = Router();
const prisma = new PrismaClient();
const leaders = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD);
const reviewers = allowRoles(UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD, UserRole.CLASS_TEACHER, UserRole.TEACHER);
router.use(requireAuth);

async function classAccess(req, classStreamId, academicYearId) {
  if ([UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD].includes(req.user.role)) return true;
  const profile = await prisma.teacherProfile.findUnique({ where: { userId: req.user.id } });
  if (!profile) return false;
  const [classTeacher, subjectTeacher] = await Promise.all([
    prisma.classTeacherAssignment.findFirst({ where: { teacherProfileId: profile.id, classStreamId, academicYearId } }),
    prisma.teacherAssignment.findFirst({ where: { teacherProfileId: profile.id, classStreamId, academicYearId } })
  ]);
  return Boolean(classTeacher || subjectTeacher);
}
async function isClassTeacher(req, classStreamId, academicYearId) {
  if ([UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD].includes(req.user.role)) return true;
  const profile = await prisma.teacherProfile.findUnique({ where: { userId: req.user.id } });
  if (!profile) return false;
  return Boolean(await prisma.classTeacherAssignment.findFirst({ where: { teacherProfileId: profile.id, classStreamId, academicYearId } }));
}

router.get("/class", reviewers, async (req, res, next) => {
  try {
    const { classStreamId, academicYearId, termId } = req.query;
    if (!classStreamId || !academicYearId || !termId) return res.status(400).json({ error: "Choose a class, academic year and term." });
    const stream = await prisma.classStream.findFirst({ where: { id: String(classStreamId), grade: { schoolId: req.user.schoolId } }, include: { grade: true } });
    const year = await prisma.academicYear.findFirst({ where: { id: String(academicYearId), schoolId: req.user.schoolId } });
    const term = await prisma.term.findFirst({ where: { id: String(termId), academicYearId: String(academicYearId) } });
    if (!stream || !year || !term) return res.status(404).json({ error: "Selected class, year or term was not found in this school." });
    if (!await classAccess(req, stream.id, year.id)) return res.status(403).json({ error: "You are not assigned to this class." });
    let visibleSubjectIds = null;
    if (![UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD].includes(req.user.role)) {
      const profile = await prisma.teacherProfile.findUnique({ where: { userId: req.user.id } });
      const appointedClassTeacher = profile && await prisma.classTeacherAssignment.findFirst({ where: { teacherProfileId: profile.id, classStreamId: stream.id, academicYearId: year.id } });
      if (!appointedClassTeacher) {
        const assigned = profile ? await prisma.teacherAssignment.findMany({ where: { teacherProfileId: profile.id, classStreamId: stream.id, academicYearId: year.id }, select: { subjectId: true } }) : [];
        visibleSubjectIds = assigned.map(x => x.subjectId);
      }
    }
    const [enrollments, allAssessments, classTeacher, attendanceGroups] = await Promise.all([
      prisma.enrollment.findMany({ where: { classStreamId: stream.id, academicYearId: year.id, status: "ACTIVE", student: { schoolId: req.user.schoolId, isActive: true } }, orderBy: { student: { lastName: "asc" } }, include: { student: { select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true, photoData: true } } } }),
      prisma.assessment.findMany({ where: { classStreamId: stream.id, academicYearId: year.id, termId: term.id, submittedAt: { not: null }, ...(visibleSubjectIds ? { subjectId: { in: visibleSubjectIds } } : {}) }, include: { subject: { select: { id: true, name: true } }, createdBy: { select: { firstName: true, lastName: true } }, results: { select: { studentId: true, score: true, achievement: true, teacherComment: true } } }, orderBy: [{ subject: { name: "asc" } }, { assessmentDate: "asc" }] }),
      prisma.classTeacherAssignment.findFirst({ where: { classStreamId: stream.id, academicYearId: year.id }, include: { teacherProfile: { include: { user: { select: { firstName: true, lastName: true } } } } } }),
      prisma.attendance.groupBy({ by: ["studentId", "status"], where: { classStreamId: stream.id, date: { gte: term.startDate, lte: term.endDate }, studentId: { in: (await prisma.enrollment.findMany({ where: { classStreamId: stream.id, academicYearId: year.id, status: "ACTIVE" }, select: { studentId: true } })).map(x => x.studentId) } }, _count: { _all: true } })
    ]);
    const reports = await prisma.learnerReport.findMany({ where: { classStreamId: stream.id, academicYearId: year.id, termId: term.id }, include: { student: { select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true } } } });
    const assessments = allAssessments;
    const curriculumNames = learningAreasForGrade(stream.grade.level);
    // Always show every grade-specific curriculum learning area, even when no mark has been entered.
    const reportSubjectMap = new Map(curriculumNames.map(name => [name, { id: "curriculum:" + name, name }]));
    for (const assessment of assessments) reportSubjectMap.set(assessment.subject.name, assessment.subject);
    const reportSubjects = [...reportSubjectMap.values()].sort((a, b) => a.name.localeCompare(b.name));
    const reportMap = new Map((visibleSubjectIds ? [] : reports).map(x => [x.studentId, x]));
    const attendanceMap = new Map();
    for (const item of attendanceGroups) { const current = attendanceMap.get(item.studentId) || { present: 0, absent: 0 }; if (item.status === "PRESENT" || item.status === "LATE") current.present += item._count._all; if (item.status === "ABSENT") current.absent += item._count._all; attendanceMap.set(item.studentId, current); }
    const learners = enrollments.map(e => {
      const learnerAssessments = assessments.map(a => {
        const result = a.results.find(r => r.studentId === e.studentId);
        return { assessmentId: a.id, title: a.title, subject: a.subject.name, kind: a.kind, score: result?.score === null || result?.score === undefined ? null : Number(result.score), maxScore: a.maxScore === null || a.maxScore === undefined ? null : Number(a.maxScore), achievement: result?.achievement || null, teacherComment: result?.teacherComment || null, teacherName: [a.createdBy.firstName, a.createdBy.lastName].join(" ") };
      });
      const completed = learnerAssessments.filter(x => x.score !== null || x.achievement || x.teacherComment).length;
      return { ...e.student, report: reportMap.get(e.studentId) || null, attendance: attendanceMap.get(e.studentId) || { present: 0, absent: 0 }, assessmentResults: learnerAssessments, completedAssessments: completed, totalAssessments: assessments.length, missingAssessments: Math.max(0, assessments.length - completed) };
    });
    const school = await prisma.school.findUnique({ where: { id: req.user.schoolId }, select: { name: true, county: true } });
    res.json({ school, subjects: reportSubjects, class: { id: stream.id, name: stream.name, grade: stream.grade.name, label: stream.grade.name + " · " + stream.name }, academicYear: year, term, classTeacher: classTeacher ? [classTeacher.teacherProfile.user.firstName, classTeacher.teacherProfile.user.lastName].join(" ") : null, assessments: assessments.map(a => ({ id: a.id, title: a.title, subject: a.subject.name, kind: a.kind })), learners });
  } catch (error) { next(error); }
});

router.post("/compile", reviewers, async (req, res, next) => {
  try {
    const p = z.object({ classStreamId: z.string().min(1), academicYearId: z.string().min(1), termId: z.string().min(1) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Choose a class, academic year and term." });
    const d = p.data;
    const [stream, year, term] = await Promise.all([
      prisma.classStream.findFirst({ where: { id: d.classStreamId, grade: { schoolId: req.user.schoolId } } }),
      prisma.academicYear.findFirst({ where: { id: d.academicYearId, schoolId: req.user.schoolId } }),
      prisma.term.findFirst({ where: { id: d.termId, academicYearId: d.academicYearId } })
    ]);
    if (!stream || !year || !term) return res.status(404).json({ error: "Selected class, year or term was not found." });
    if (!await isClassTeacher(req, stream.id, year.id)) return res.status(403).json({ error: "Only the appointed class teacher or school leadership can compile class reports." });
    const enrollments = await prisma.enrollment.findMany({ where: { classStreamId: stream.id, academicYearId: year.id, status: "ACTIVE", student: { schoolId: req.user.schoolId, isActive: true } }, select: { studentId: true } });
    if (!enrollments.length) return res.status(400).json({ error: "This class has no active enrolled learners." });
    await prisma.$transaction(async tx => {
      for (const e of enrollments) await tx.learnerReport.upsert({
        where: { studentId_academicYearId_termId: { studentId: e.studentId, academicYearId: year.id, termId: term.id } },
        create: { studentId: e.studentId, classStreamId: stream.id, academicYearId: year.id, termId: term.id, createdById: req.user.id },
        update: { classStreamId: stream.id }
      });
      await tx.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "CLASS_REPORTS_COMPILED", entityType: "ClassStream", entityId: stream.id, details: { academicYearId: year.id, termId: term.id, learnerCount: enrollments.length } } });
    });
    res.status(201).json({ message: "Draft report forms prepared for the enrolled class.", count: enrollments.length });
  } catch (error) { next(error); }
});

router.patch("/:id/class-review", reviewers, async (req, res, next) => {
  try {
    const p = z.object({ classTeacherComment: z.string().trim().min(3).max(1500), attendancePresent: z.number().int().min(0).max(400).optional(), attendanceAbsent: z.number().int().min(0).max(400).optional(), learnerStrengths: z.string().trim().max(1500).optional(), areasForSupport: z.string().trim().max(1500).optional(), coreCompetencies: z.string().trim().max(1500).optional(), coreValues: z.string().trim().max(1500).optional(), communityServiceLearning: z.string().trim().max(1500).optional(), pertinentContemporaryIssues: z.string().trim().max(1500).optional(), learnerConduct: z.string().trim().max(1500).optional() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Enter a valid class teacher comment and attendance totals." });
    const report = await prisma.learnerReport.findFirst({ where: { id: req.params.id, student: { schoolId: req.user.schoolId } } });
    if (!report) return res.status(404).json({ error: "Report form not found." });
    if (!await isClassTeacher(req, report.classStreamId, report.academicYearId)) return res.status(403).json({ error: "Only the appointed class teacher or school leadership can complete this class review." });
    if ([LearnerReportStatus.APPROVED, LearnerReportStatus.RELEASED].includes(report.status)) return res.status(409).json({ error: "This report is approved or released and is locked." });
    const updated = await prisma.learnerReport.update({ where: { id: report.id }, data: { classTeacherComment: p.data.classTeacherComment, attendancePresent: p.data.attendancePresent ?? report.attendancePresent, attendanceAbsent: p.data.attendanceAbsent ?? report.attendanceAbsent, learnerStrengths: p.data.learnerStrengths, areasForSupport: p.data.areasForSupport, coreCompetencies: p.data.coreCompetencies, coreValues: p.data.coreValues, communityServiceLearning: p.data.communityServiceLearning, pertinentContemporaryIssues: p.data.pertinentContemporaryIssues, learnerConduct: p.data.learnerConduct, status: LearnerReportStatus.SUBMITTED, reviewedById: req.user.id } });
    await prisma.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "LEARNER_REPORT_SUBMITTED", entityType: "LearnerReport", entityId: report.id } });
    res.json({ message: "Class review submitted to school leadership.", report: updated });
  } catch (error) { next(error); }
});

router.post("/:id/approve", leaders, async (req, res, next) => {
  try {
    const report = await prisma.learnerReport.findFirst({ where: { id: req.params.id, student: { schoolId: req.user.schoolId } } });
    if (!report) return res.status(404).json({ error: "Report form not found." });
    if (report.status !== LearnerReportStatus.SUBMITTED) return res.status(409).json({ error: "Only a class-teacher-submitted report can be approved." });
    const p = z.object({ headteacherComment: z.string().trim().max(1500).optional() }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Enter a valid headteacher comment." });
    const updated = await prisma.learnerReport.update({ where: { id: report.id }, data: { status: LearnerReportStatus.APPROVED, approvedById: req.user.id, ...(p.data.headteacherComment !== undefined ? { headteacherComment: p.data.headteacherComment } : {}) } });
    await prisma.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "LEARNER_REPORT_APPROVED", entityType: "LearnerReport", entityId: report.id } });
    res.json({ message: "Report approved.", report: updated });
  } catch (error) { next(error); }
});

router.post("/:id/release", leaders, async (req, res, next) => {
  try {
    const report = await prisma.learnerReport.findFirst({ where: { id: req.params.id, student: { schoolId: req.user.schoolId } } });
    if (!report) return res.status(404).json({ error: "Report form not found." });
    if (report.status !== LearnerReportStatus.APPROVED) return res.status(409).json({ error: "Approve the report before releasing it to the guardian." });
    const updated = await prisma.learnerReport.update({ where: { id: report.id }, data: { status: LearnerReportStatus.RELEASED, releasedAt: new Date() } });
    await prisma.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "LEARNER_REPORT_RELEASED", entityType: "LearnerReport", entityId: report.id } });
    const student = await prisma.student.findFirst({ where: { id: report.studentId, schoolId: req.user.schoolId }, include: { guardians: { include: { guardian: { select: { phone: true } } } } } });
    const phones = (student?.guardians || []).map(x => x.guardian.phone);
    const portal = process.env.FRONTEND_URL || "https://ndere-school-web.onrender.com";
    void sendSchoolNotifications(phones, "NDERE COMPREHENSIVE SCHOOL: A learner report for " + (student?.firstName || "your learner") + " " + (student?.lastName || "") + " has been released. Sign in to the parent portal to view it: " + portal);
    res.json({ message: "Report released. SMS and WhatsApp notifications are being sent where configured.", report: updated });
  } catch (error) { next(error); }
});


router.post("/class/share", reviewers, async (req, res, next) => {
  try {
    const p = z.object({ classStreamId: z.string().min(1), academicYearId: z.string().min(1), termId: z.string().min(1) }).safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Choose a class, academic year and term." });
    const { classStreamId, academicYearId, termId } = p.data;
    const stream = await prisma.classStream.findFirst({ where: { id: classStreamId, grade: { schoolId: req.user.schoolId } }, include: { grade: true } });
    const year = await prisma.academicYear.findFirst({ where: { id: academicYearId, schoolId: req.user.schoolId } });
    const term = await prisma.term.findFirst({ where: { id: termId, academicYearId } });
    if (!stream || !year || !term) return res.status(404).json({ error: "Selected class, year or term was not found." });
    if (!await isClassTeacher(req, stream.id, year.id)) return res.status(403).json({ error: "Only the appointed class teacher or school leadership can share this class's reports." });
    const canApproveAndShare = [UserRole.HEADTEACHER, UserRole.DEPUTY_HEADTEACHER, UserRole.HOD].includes(req.user.role);
    const shareStatuses = canApproveAndShare ? [LearnerReportStatus.SUBMITTED, LearnerReportStatus.APPROVED] : [LearnerReportStatus.APPROVED];
    const reports = await prisma.learnerReport.findMany({
      where: { classStreamId, academicYearId, termId, status: { in: shareStatuses }, student: { schoolId: req.user.schoolId, isActive: true } },
      include: {
        student: {
          include: {
            guardians: {
              include: {
                guardian: {
                  select: { firstName: true, lastName: true, phone: true }
                }
              }
            }
          }
        }
      }
    });
    if (!reports.length) return res.status(409).json({ error: "There are no submitted or approved reports ready to share. Class teachers must submit their reviews first." });
    const assessments = await prisma.assessment.findMany({
      where: { classStreamId, academicYearId, termId, submittedAt: { not: null } },
      include: { subject: { select: { name: true } }, results: { select: { studentId: true, score: true, achievement: true } } },
      orderBy: { subject: { name: "asc" } }
    });
    const curriculumNames = learningAreasForGrade(stream.grade.level);
    const subjectNames = [...new Set([...curriculumNames, ...assessments.map(x => x.subject.name)])].sort((a, b) => a.localeCompare(b));
    const delivery = [];
    for (const report of reports) {
      const student = report.student;
      const guardianPhones = [...new Set((student.guardians || []).map(x => x.guardian.phone).filter(Boolean))];
      const fullName = [student.firstName, student.middleName, student.lastName].filter(Boolean).join(" ");
      const lines = subjectNames.map(subjectName => {
        const subjectAssessments = assessments.filter(a => a.subject.name === subjectName);
        const recorded = subjectAssessments.map(a => {
          const result = a.results.find(x => x.studentId === student.id);
          if (!result) return null;
          const parts = [];
          if (result.score !== null) parts.push(String(Number(result.score)) + (a.maxScore !== null ? "/" + String(Number(a.maxScore)) : ""));
          if (result.achievement) parts.push(result.achievement);
          return parts.length ? parts.join(" · ") : null;
        }).filter(Boolean);
        return subjectName + ": " + (recorded.length ? recorded.join(", ") : "N/A");
      });
      const message = [
        "NDERE COMPREHENSIVE SCHOOL",
        "CBC learner progress report",
        "Learner: " + fullName,
        "Admission: " + student.admissionNumber,
        "Class: " + stream.grade.name + " " + stream.name,
        "Term: " + term.name + " " + year.name,
        ...lines,
        "Strengths: " + (report.learnerStrengths || "N/A"),
        "Areas for support: " + (report.areasForSupport || "N/A"),
        "Core competencies: " + (report.coreCompetencies || "N/A"),
        "Core values: " + (report.coreValues || "N/A"),
        "Community service learning: " + (report.communityServiceLearning || "N/A"),
        "PCIs: " + (report.pertinentContemporaryIssues || "N/A"),
        "Conduct and participation: " + (report.learnerConduct || "N/A"),
        report.classTeacherComment ? "Class teacher: " + report.classTeacherComment : "Class teacher: N/A",
        report.headteacherComment ? "School remarks: " + report.headteacherComment : "School remarks: N/A",
        "Detailed report: sign in to your secure parent portal."
      ].filter(Boolean).join("\n").slice(0, 4000);
      if (report.status === LearnerReportStatus.SUBMITTED) {
        await prisma.learnerReport.update({ where: { id: report.id }, data: { status: LearnerReportStatus.APPROVED, approvedById: req.user.id } });
        await prisma.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "LEARNER_REPORT_APPROVED", entityType: "LearnerReport", entityId: report.id } });
      }
      await prisma.learnerReport.update({ where: { id: report.id }, data: { status: LearnerReportStatus.RELEASED, releasedAt: new Date() } });
      const sent = [];
      for (const phone of guardianPhones) sent.push({ phone, ...(await sendSchoolSmsNotification(phone, message)) });
      delivery.push({ learner: fullName, admissionNumber: student.admissionNumber, guardianCount: guardianPhones.length, sent });
      await prisma.auditLog.create({ data: { schoolId: req.user.schoolId, userId: req.user.id, action: "CLASS_LEARNER_REPORT_SHARED", entityType: "LearnerReport", entityId: report.id, details: { guardianCount: guardianPhones.length, classStreamId, termId } } });
    }
    const notified = delivery.filter(x => x.sent.some(s => s.ok)).length;
    res.json({ message: "Approved reports released individually. Each linked guardian was sent only their learner's report summary.", learners: delivery.length, notified, delivery });
  } catch (error) { next(error); }
});

export default router;
