const RELIGION = ["Christian Religious Education", "Islamic Religious Education", "Hindu Religious Education"];
const LANGUAGES = ["Indigenous Language"];
const FOREIGN_LANGUAGES = ["Arabic", "Mandarin", "French", "German"];
const PREPRIMARY = ["Language Activities", "Mathematical Activities", "Environmental Activities", "Psychomotor and Creative Activities", "Religious Education Activities"];
const LOWER = ["English", "Kiswahili", "Mathematical Activities", "Environmental Activities", "Creative Activities", ...LANGUAGES];
const UPPER = ["English", "Kiswahili", "Mathematics", "Agriculture & Nutrition", "Social Studies", "Creative Activities", "Science & Technology", ...LANGUAGES, ...FOREIGN_LANGUAGES];
const JUNIOR = ["Agriculture", "Pre-Technical Studies", "Creative Arts and Sports", "Integrated Science", "Social Studies", "Mathematics", "English", "Kiswahili", ...LANGUAGES, ...FOREIGN_LANGUAGES];

export function learningAreasForGrade(level) {
  if (level <= 0) return [...PREPRIMARY];
  const core = level <= 3 ? LOWER : level <= 6 ? UPPER : JUNIOR;
  return [...core, ...RELIGION];
}

export function gradeLabel(level) {
  return ({ "-2": "Playgroup", "-1": "PP1", "0": "PP2" })[String(level)] || ("Grade " + level);
}

function utcDate(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Creates Playgroup, PP1, PP2 and Grades 1–9 and the current
 * calendar year/terms on demand. Safe to call repeatedly.
 */
export async function ensureSchoolSetup(prisma, schoolId, now = new Date()) {
  const yearNumber = Number(new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", year: "numeric" }).format(now));
  const yearName = String(yearNumber);
  const schoolLevels = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const allAreas = [...new Set(schoolLevels.flatMap(learningAreasForGrade))];
  const [existingGrades, existingSubjects, currentYear] = await Promise.all([
    prisma.grade.findMany({ where: { schoolId }, select: { id: true, level: true, streams: { select: { name: true } } } }),
    prisma.subject.findMany({ where: { schoolId }, select: { name: true } }),
    prisma.academicYear.findFirst({ where: { schoolId, isCurrent: true }, include: { _count: { select: { terms: true } } } })
  ]);
  const levelsReady = schoolLevels.every((level) =>
    existingGrades.some((grade) => grade.level === level && grade.streams.some((stream) => stream.name === "A"))
  );
  const subjectsReady = allAreas.every((name) => existingSubjects.some((subject) => subject.name === name));
  if (levelsReady && subjectsReady && currentYear?.name === yearName && currentYear._count.terms >= 3) {
    return { grades: existingGrades, year: currentYear };
  }
  return prisma.$transaction(async (tx) => {
    const grades = [];
    for (const level of schoolLevels) {
      const grade = await tx.grade.upsert({
        where: { schoolId_level: { schoolId, level } },
        create: { schoolId, level, name: gradeLabel(level) },
        update: { name: gradeLabel(level) }
      });
      grades.push(grade);
      // Every grade starts with one standard class. Additional streams are
      // optional and are only needed when the school actually has parallel classes.
      await tx.classStream.upsert({
        where: { gradeId_name: { gradeId: grade.id, name: "A" } },
        create: { gradeId: grade.id, name: "A" },
        update: {}
      });
    }

    for (const name of allAreas) {
      await tx.subject.upsert({
        where: { schoolId_name: { schoolId, name } },
        create: { schoolId, name },
        update: {}
      });
    }

    const existingYear = await tx.academicYear.findUnique({
      where: { schoolId_name: { schoolId, name: yearName } }
    });
    const currentYearEnrollmentCount = existingYear
      ? await tx.enrollment.count({ where: { academicYearId: existingYear.id } })
      : 0;
    const previousYear = !existingYear || currentYearEnrollmentCount === 0
      ? await tx.academicYear.findFirst({
          where: { schoolId, startDate: { lt: utcDate(yearNumber, 1, 1) } },
          orderBy: { startDate: "desc" }
        })
      : null;
    await tx.academicYear.updateMany({
      where: { schoolId, isCurrent: true, name: { not: yearName } },
      data: { isCurrent: false }
    });
    const year = await tx.academicYear.upsert({
      where: { schoolId_name: { schoolId, name: yearName } },
      create: {
        schoolId, name: yearName, isCurrent: true,
        startDate: utcDate(yearNumber, 1, 1), endDate: utcDate(yearNumber, 12, 31)
      },
      update: { isCurrent: true }
    });

    // At the start of a new calendar year, carry active learners forward one
    // grade automatically. Grade 9 learners complete junior school.
    if (previousYear) {
      const previousEnrollments = await tx.enrollment.findMany({
        where: {
          academicYearId: previousYear.id,
          status: "ACTIVE",
          classStream: { grade: { schoolId } }
        },
        include: { classStream: { include: { grade: true } } }
      });
      const promotions = [];
      for (const enrollment of previousEnrollments) {
        const nextLevel = enrollment.classStream.grade.level + 1;
        if (nextLevel > 9) {
          await tx.enrollment.update({
            where: { id: enrollment.id },
            data: { status: "COMPLETED" }
          });
          continue;
        }
        const nextGrade = grades.find((grade) => grade.level === nextLevel);
        if (!nextGrade) continue;
        const nextStream = await tx.classStream.upsert({
          where: {
            gradeId_name: {
              gradeId: nextGrade.id,
              name: enrollment.classStream.name
            }
          },
          create: { gradeId: nextGrade.id, name: enrollment.classStream.name },
          update: {}
        });
        promotions.push({
          studentId: enrollment.studentId,
          classStreamId: nextStream.id,
          academicYearId: year.id
        });
      }
      if (promotions.length) {
        await tx.enrollment.createMany({ data: promotions, skipDuplicates: true });
      }
    }

    const termRanges = [
      { name: "Term 1", startDate: utcDate(yearNumber, 1, 1), endDate: utcDate(yearNumber, 4, 30) },
      { name: "Term 2", startDate: utcDate(yearNumber, 5, 1), endDate: utcDate(yearNumber, 8, 31) },
      { name: "Term 3", startDate: utcDate(yearNumber, 9, 1), endDate: utcDate(yearNumber, 12, 31) }
    ];
    for (const term of termRanges) {
      await tx.term.upsert({
        where: { academicYearId_name: { academicYearId: year.id, name: term.name } },
        create: { academicYearId: year.id, ...term },
        // Preserve dates already reviewed and adjusted by school leadership.
        update: {}
      });
    }
    return { grades, year };
  });
}
