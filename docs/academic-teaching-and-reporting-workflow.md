# Academic teaching and learner reporting workflow

## Admission and class placement
New learner admission requires an academic year and class stream. The student record and active enrolment are written in one database transaction so a learner cannot be left half-admitted.

## Teaching allocation
School leadership creates a subject teaching allocation for each teacher, class stream, subject and academic year. A teacher can have several allocations, and a class can have several subject teachers. A separate class-teacher allocation appoints one class teacher per class stream and academic year.

## Subject assessment entry
Teachers see only their assigned class streams and learning areas. They create assessments, enter one result per active learner, and submit the completed assessment for review. Submission is blocked until every active learner has a result. School leaders publish submitted assessments.

## Class teacher report compilation
The appointed class teacher selects a class, academic year and term, prepares draft learner report forms, reviews submitted subject assessment evidence, records attendance totals and writes each learner's overall comment. Subject teachers cannot edit another teacher's results through the class review workflow.

## Leadership approval and guardian release
The headteacher or deputy approves a submitted learner report only after every submitted term assessment has a result for that learner. Approval records the leadership comment. Releasing a report makes it available in the linked guardian portal. Published report records are not silently overwritten.

## Access controls
Every operation is school-scoped and assignment-checked by the API. UI filtering is supplementary; it is not the security boundary. Key allocation, assessment, report, approval and release actions are written to the school audit log.

## Operational setup
1. Configure Grades 1–9, actual streams, academic years and terms.
2. Register teachers and staff profiles.
3. Allocate subject teachers and class teachers for each academic year.
4. Register learners directly into their class streams.
5. Create subject assessments, enter results and submit them.
6. Compile, review, approve and release learner report forms.

Use fictional records on the free staging database. Move to a persistent production database with backups and restore testing before entering real learner records.
