# NDERE Architecture Notes

## Initial scope
Public-school management for Primary and Junior School, Grades 1–9. The application is web-first and responsive.

## Environments
- Local development: fictional/sample data only.
- Test/staging: synthetic records and payment-provider sandbox credentials.
- Production: approved school data, restricted access, HTTPS, backups and monitoring.

## Core modules
1. Administration and access control
2. Student admission and learner profiles
3. Guardian relationships
4. Grades, streams and academic years
5. CBC learning areas and assessment records
6. Attendance
7. Staff and teacher assignments
8. Fee accounts, charges, payment records and receipts
9. Communication
10. Reports and audit trails

## Important implementation rules
- A student has one school admission record and year-specific enrolments.
- Every school-data API request must enforce the authenticated user's school scope and role permissions.
- A payment is not confirmed from a screenshot or SMS text. Confirm it only after server-side verification with the payment provider.
- Never overwrite financial transactions or approved assessment results silently; use reversals/corrections with audit records.
- Do not enter real learner data until privacy notices, lawful basis, child-data safeguards, access roles and backup procedures are approved.
- Public-school charges and collections must follow applicable government policy and authorised school arrangements.

## Next engineering steps
1. Validate and migrate the Prisma schema against a provisioned PostgreSQL database.
2. Implement authentication, secure sessions and role-based middleware.
3. Implement school profile and academic-year setup APIs.
4. Connect the dashboard to authenticated APIs.
5. Add tests for school isolation, role permissions and audit logging.
