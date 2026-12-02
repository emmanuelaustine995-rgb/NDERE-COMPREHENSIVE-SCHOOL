# NDERE Comprehensive School — first administrator setup

This is a controlled, one-time setup flow. Do not publish the bootstrap secret or place it in frontend code.

## 1. Render environment variables

On the `ndere-school-api` service, confirm:

- `DATABASE_URL`: supplied by the Render PostgreSQL database.
- `SESSION_SECRET`: a long, randomly generated secret.
- `BOOTSTRAP_SECRET`: generate a separate long random secret and keep it private.
- `FRONTEND_ORIGIN`: the exact deployed web origin, for example `https://ndere-school-web.onrender.com`.

Redeploy the API after changing environment variables.

## 2. Create the first school administrator

Send one HTTPS POST request to:

`https://ndere-school-api.onrender.com/api/auth/bootstrap`

Headers: `Content-Type: application/json` and `x-bootstrap-secret: YOUR_PRIVATE_BOOTSTRAP_SECRET`.

JSON body:

```json
{
  "schoolName": "NDERE COMPREHENSIVE SCHOOL",
  "county": "Your county",
  "firstName": "School",
  "lastName": "Administrator",
  "email": "admin@example.com",
  "phone": "07XXXXXXXX",
  "password": "Use-a-unique-password-at-least-12-chars"
}
```

Use the school's authorised administrator details. The endpoint is disabled unless the secret is configured. It refuses a second initial account and creates the school, administrator and audit event in one transaction.

## 3. Sign in

POST JSON to `/api/auth/login`:

```json
{ "email": "admin@example.com", "password": "your-password" }
```

The response contains an eight-hour bearer token. Send it as `Authorization: Bearer TOKEN` to `/api/auth/me`.

## Security notes

- Never share the bootstrap secret or administrator password in chat, screenshots or source control.
- Remove `BOOTSTRAP_SECRET` from Render after creating the first administrator.
- This initial API returns a bearer token; the frontend must store it using a secure session approach and never put it in a URL or logs.
- Free staging databases are not suitable for live learner or finance records. Production requires a persistent database, backups, migrations, monitoring and a tested recovery plan.
- Full staff/parent registration, learner CRUD, fee management and payment collection are not yet implemented.
