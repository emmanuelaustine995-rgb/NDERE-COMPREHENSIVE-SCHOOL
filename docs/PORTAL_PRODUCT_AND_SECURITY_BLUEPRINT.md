# NDERE Comprehensive School — Product, Portal and Security Blueprint

## Product direction
NDERE is a school information and learning-management workspace for a Kenyan public school serving primary and junior school learners (Grades 1–9). It should feel as clear and dependable as a mature university student portal, while remaining simple enough for a parent using a low-cost Android phone and a teacher working between lessons.

The product is not a university clone. It borrows proven higher-education service patterns and adapts them to a school:
- One identity and one sign-in entry point, followed by a role-specific home screen.
- Persistent, predictable navigation with a clear page title, breadcrumbs and visible account identity.
- Self-service access only to information the signed-in person is entitled to see.
- A single source of truth for enrolment, class placement, timetables, attendance, assessment and finance.
- Clear workflow states (draft, submitted, pending verification, confirmed, rejected/returned) rather than ambiguous success messages.
- Search, filters, pagination, downloadable/printable official documents and a visible history of important actions.
- Responsive layouts for portrait mobile, landscape mobile, tablet and desktop.

## Role workspaces

### Headteacher / deputy headteacher
School overview; admissions and transfers; grade, stream, subject, academic year and term setup; staff accounts and role assignment; timetable approval; assessment oversight; official reports; finance oversight; audit history; school notices and configuration. Sensitive actions require confirmation and an audit event.

### Teacher / class teacher
Personal timetable and assigned classes; class register with bulk attendance and correction history; assessment entry by class, learning area, term and assessment type; validation against maximum score; learner progress summaries and report-card preparation. Only assigned classes and learners should be visible once teacher-to-class assignments are enforced.

### Bursar
Fee structures and learner charges; payment capture; pending verification queue; confirmed receipts; reversals and reconciliation; daily, term and annual summaries with CSV/print export. Cash, bank and other manual channels must be distinguished from a live provider confirmation. No permission to alter academic results.

### Parent / guardian
A verified account linked by the school to one or more children, never by admission number alone. Provide a child switcher for siblings, each child's class, attendance, timetable, notices, progress reports and fee statement. Guardian access is limited to linked children and must not reveal unrelated learners, staff-only comments or internal safeguarding notes.

### Learner (future phase)
Age-appropriate view of own timetable, learning resources, homework and approved progress feedback. No access to finance, sensitive family details or another learner's records. Introduce learner accounts only with school-approved safeguarding and authentication policy.

### Librarian / storekeeper (future phase)
Separate cataloguing, issue/return, stock movements and low-stock workflows. Restrict inventory access to the relevant role.

## Core school workflows
1. School setup: verify school identity and administrator; configure school year and terms; prepare Grades 1–9; create streams and learning areas; invite authorised staff.
2. Admission: check duplicate admission number; capture minimum necessary learner details; link parent/guardian; issue admission confirmation; record operator and timestamp.
3. Class placement: enrol learner in one stream per academic year; transfer/withdraw through a recorded status transition, not destructive deletion.
4. Attendance: select class/date/session; prefill active enrolments; mark each learner; save once; permit controlled correction with audit history.
5. Assessment: define learning area, class, year, term, assessment type and maximum score; enter learner outcomes; validate ranges; review and publish only after authorised approval.
6. Timetable: create lessons with class, learning area, teacher, day, time and room; detect class and teacher clashes; show a weekly grid on mobile and desktop.
7. Fees: configure charges by year/term/category; record payment; keep unverified payments pending; confirm only after evidence/reconciliation; issue a uniquely numbered receipt; support reversal with a reason and audit trail.
8. Parent communication: publish school notices and targeted messages; record delivery state; do not expose phone numbers or family details to unrelated users.
9. Reports: produce class lists, attendance summaries, learner progress reports, fee statements and school aggregates; every export must obey the same server-side access rules as the screen.

## UX rules
- Design mobile-first; no essential action should require hover or a complex gesture.
- Use plain labels and familiar language; explain abbreviations such as CBC the first time.
- Keep primary actions in a consistent location; use one clear primary action per panel.
- Use field labels, examples, validation next to the field and preserve entered data after recoverable errors.
- Use searchable selectors for long lists; avoid asking users to type IDs.
- Provide empty, loading, error, saved and permission-denied states for every data screen.
- Use tables on desktop and stacked cards or horizontally scrollable tables on narrow screens.
- Never rely on colour alone for status; include text and icons.
- Support keyboard operation, visible focus, readable contrast, screen-reader labels and reduced motion.
- Keep touch targets comfortably large and prevent sticky headers from hiding form actions.
- Use consistent page titles, breadcrumb location and navigation labels across modules.
- Global search and notification controls must not appear functional until wired to real features.

## Security and child-data protection
The school processes children's personal data. Apply privacy by design and default:
- Collect only fields required for a defined school purpose; make optional fields genuinely optional.
- Document the lawful basis, privacy notice, retention schedule and parent/guardian communication process.
- Establish and record appropriate parent/guardian authority and consent where required for child data processing.
- Enforce tenant scope by school ID and role permissions on every API route, not just by hiding frontend navigation.
- Guardian records must be linked by a school-controlled invitation/verification process. Do not create guardian login by matching a phone number or admission number supplied by an unauthenticated visitor.
- Use secure, revocable sessions; prefer httpOnly, Secure, SameSite cookies with CSRF protection over long-lived tokens in browser storage.
- Add login throttling, password reset with short-lived one-time tokens, session revocation and account deactivation.
- Encrypt transport with HTTPS; restrict production database access; keep secrets in Render environment variables; never commit credentials.
- Audit admissions, changes to learner identity, class placement, assessment publication, fee changes, payment verification/reversal, role changes and exports.
- Use immutable financial references. Never delete confirmed payments; reverse them with a reason and a linked audit event.
- Back up production data, test restoration and set a retention/deletion policy.
- Perform a Data Protection Impact Assessment before high-risk processing and obtain specialist/legal review before production rollout.

## Reliability and release gates

### Development / staging
Use synthetic learner and payment data only. Keep CI checks for Prisma validation, backend syntax, frontend production build and automated API tests. Verify API health and database connectivity after every deploy. Keep schema changes reviewed and reproducible.

### Production readiness
- Replace deploy-time Prisma db push with committed migrations and prisma migrate deploy.
- Use a persistent production database with automated backups, restore testing and monitoring.
- Add automated tests for role access, cross-school isolation, duplicate admission, attendance upsert, assessment score limits, payment concurrency and receipt uniqueness.
- Add request IDs, structured logs, uptime checks and alerts for failed background jobs.
- Validate M-Pesa using approved Daraja credentials, validated callbacks, idempotency and reconciliation. A locally recorded payment is not an M-Pesa confirmation.
- Run accessibility checks against WCAG 2.2 AA and test with teachers, parents and school administrators before launch.

## Delivery roadmap
1. Stabilise and secure current modules: authentication, learner directory, academic setup, staff, attendance, assessments, finance, timetable and reports.
2. Complete dashboard with live, role-appropriate metrics and accurate setup progress.
3. Add terms, CBC assessment moderation/publication, printable report cards and school calendar.
4. Build verified guardian accounts and a strict child-linked parent portal.
5. Complete financial receipt numbering, reversal and reconciliation; integrate M-Pesa only after provider credentials and callback verification are available.
6. Add notices, messaging delivery history, learning resources, library and inventory modules.
7. Harden production: migrations, session security, backups, monitoring, accessibility and privacy review.

## University portal research translated for NDERE

The reference review supports a unified portal with role-specific workspaces rather than a set of disconnected pages:

- **Harvard my.Harvard:** its student workspace brings together academic tasks, course discovery/enrolment, progress, advising, financial information and official documents. Its administrator area is explicitly task-oriented and access is requested by role and reason. NDERE should use a single school sign-in, then show each role only the relevant tasks and records. Do not copy university complexity such as cross-registration; adapt the workflow to grade/stream placement and CBC learning areas.
- **Stanford Axess:** students use one hub for class enrolment, contact information, grades, transcripts and bills. Stanford's finance system keeps a consolidated transaction history and dynamic balance, and a student can explicitly invite a parent/other authorised payer. NDERE should model a learner account as the single financial ledger and make guardian access an explicit, revocable school-authorised relationship—not a shared password or open lookup.
- **University of Nairobi student portal guidance:** the available registration guide groups student fees, timetables, course registration, results, enquiries and academic tracking in one portal navigation. This is a useful local workflow reference for grouping fees, timetable, learning/assessment, enquiries and progress in NDERE. The guide is an older 2020 document, so it is used for functional grouping rather than modern visual design.

**NDERE design decisions from this research:** one login; role-aware home; clear task lists and outstanding actions; learner-specific record pages; a single transaction history and balance; authorised guardian access; printable official outputs; and a persistent support/enquiry route. University self-service patterns are adapted to the primary/junior context and Kenya's child-data safeguards.

## Reference material
- Kenya Data Protection Act: https://kenyalaw.org/akn/ke/act/2019/24/eng
- ODPC Guidance Note for the Education Sector: https://www.odpc.go.ke/wp-content/uploads/2024/02/ODPC-Guidance-Note-for-the-Education-Sector.pdf
- ODPC Guidance Note for Processing Children's Data (2025): https://www.odpc.go.ke/wp-content/uploads/2025/11/ODPC-%E2%80%93-Guidance-Note-for-Processing-Childrens-Data.pdf
- W3C Web Content Accessibility Guidelines (WCAG) 2.2: https://www.w3.org/TR/WCAG22/
- W3C mobile accessibility guidance: https://www.w3.org/TR/mobile-accessibility-mapping/

This blueprint is an engineering and product plan, not a legal compliance certification. Obtain appropriate data-protection and legal review before using real children's records.
