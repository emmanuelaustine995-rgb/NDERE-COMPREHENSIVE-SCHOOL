# Render deployment

The root `render.yaml` defines three resources in Singapore:
- `ndere-school-web`: React/Vite static site.
- `ndere-school-api`: Node/Express API with a health endpoint.
- `ndere-school-db`: PostgreSQL database.

## Initial staging configuration
The API and database use Render's free plans to avoid unexpected charges during initial setup. This is a temporary demonstration/staging configuration, not approved for production learner or finance records. Render free PostgreSQL has a limited lifetime and free web services can spin down. Before live school use, move the database to a paid persistent plan with backups and move the API to an always-on plan.

## Create the resources
1. Open Render Dashboard and choose **New + → Blueprint**.
2. Select `emmanuelaustine995-rgb/NDERE-COMPREHENSIVE-SCHOOL` and branch `main`.
3. Review the three resources and their plans, then apply the Blueprint.
4. Wait for the database, API and static site deployments to complete.
5. Confirm the API health endpoint at `https://ndere-school-api.onrender.com/api/health`.
6. Confirm the website at `https://ndere-school-web.onrender.com`.

If Render reports that the PostgreSQL free plan is unavailable in the workspace or region, do not choose a paid plan without reviewing the cost first. Select an available staging database plan and confirm its retention and backup terms.

## Current product status
This deployment is a technical foundation only. The dashboard contains setup placeholders; the API currently exposes a health endpoint. Authentication, database migrations, school workflows, M-Pesa verification, SMS, backup policy and production security review must be completed before real learner data or payments are used.
