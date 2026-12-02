# NDERE Comprehensive School

A web-first school management platform for a Kenyan public school serving Primary and Junior School (Grades 1–9).

## Technology
- Frontend: React, Vite, JavaScript and CSS
- Backend: Node.js and Express
- Database: PostgreSQL with Prisma
- Planned integrations: M-Pesa Daraja and SMS gateway

## Project principles
- Role-based access and least privilege
- One authoritative learner record across modules
- Auditable academic and financial changes
- Privacy and child safeguarding by design
- No real learner or payment data in development demos

## Repository layout
- `frontend/`: React web application
- `backend/`: Express API
- `database/`: Prisma schema and migrations
- `docs/`: architecture and operational documentation

## Local development
1. Install Node.js 20 or later.
2. Run `npm install` from the repository root.
3. Copy `.env.example` to `.env` and configure PostgreSQL.
4. Run `npm run dev`.

The initial dashboard uses clearly labelled setup placeholders. It is not connected to live school records or payment services.
