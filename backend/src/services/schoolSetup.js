const LOWER = [
  "English", "Kiswahili", "Mathematical Activities", "Environmental Activities",
  "Creative Activities", "Indigenous Languages"
];
const RELIGION = ["Christian Religious Education", "Islamic Religious Education", "Hindu Religious Education"];
const UPPER = [
  "English", "Kiswahili", "Mathematics", "Science and Technology", "Agriculture",
  "Social Studies", "Creative Arts", "Indigenous Language", "Arabic", "French",
  "German", "Mandarin"
];
const JUNIOR = [
  "English", "Kiswahili", "Mathematics", "Integrated Science", "Social Studies",
  "Agriculture", "Pre-Technical Studies", "Creative Arts and Sports",
  "Indigenous Language", "Arabic", "French", "German", "Mandarin"
];

export function learningAreasForGrade(level) {
  const core = level <= 3 ? LOWER : level <= 6 ? UPPER : JUNIOR;
  return [...core, ...RELIGION];
}

function utcDate(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Creates the school's standard Kenyan Grades 1–9 structure and the current
 * calendar year/terms on demand. Safe to call repeatedly.
 */
export async function ensureSchoolSetup(prisma, schoolId, now = new Date()) {
  const yearNumber = Number(new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", year: "numeric" }).format(now));
  const yearName = String(yearNumber);
  return prisma.$transaction(async (tx) => {
    const grades = [];
    for (let level = 1; level <= 9; level += 1) {
      const grade = await tx.grade.upsert({
        where: { schoolId_level: { schoolId, level } },
        create: { schoolId, level, name: `Grade ${level}` },
        update: { name: `Grade ${level}` }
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

    const allAreas = [...new Set(Array.from({ length: 9 }, (_, i) => learningAreasForGrade(i + 1)).flat())];
    for (const name of allAreas) {
      await tx.subject.upsert({
        where: { schoolId_name: { schoolId, name } },
        create: { schoolId, name },
        update: {}
      });
    }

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
