# Hireflow

Recruiting workspace with a six-stage pipeline, careers page, interview scheduling and application tracking. Built with React, Express and PostgreSQL.

## Local setup

Use Node.js 24 and npm.

1. Copy `.env.example` to `.env`.
2. For local testing set `DEV_EMAIL_LINKS=true`. This exposes sign-in and invitation links in the UI. Never enable it for a public deployment.
3. Run `npm ci`, `npm run build`, then `npm start`.
4. Open `http://127.0.0.1:4173`. The first verified sign-in creates a workspace. Open **Settings** to name it, invite teammates and connect integrations.

Local data is stored in `hireflow-data`. Set `DATABASE_URL` to use PostgreSQL instead. Database credentials need permission to create tables and temporary tables. Keep the database and `.env` private.

For the old sample workspace, explicitly set `HIREFLOW_DEMO_MODE=true`. This mode uses browser cookies for access and is intended for fictional data only. Authenticated workspaces are separate from the demo.

## Team access

- **Owner** can manage all non-owner roles, invitations, workspace settings and integrations.
- **Admin** can manage recruiters and viewers, workspace settings and integrations.
- **Recruiter** can manage jobs, applications and interviews.
- **Viewer** can read workspace data and download CVs.

Invitees sign in with the email address on the invitation and accept it. Invitations expire after seven days. Sign-in links expire after 15 minutes and can be used once. Session cookies expire after seven days. Team members can switch between workspaces in Settings. The initial owner cannot be removed through the team interface.

## Email

Set `RESEND_API_KEY` and `FROM_EMAIL` to a sender on a verified Resend domain. Set `APP_URL` to the exact public origin. Sign-in links, invitations and optional candidate notifications use Resend. Recruiters can disable new-application emails in Settings. Candidates must opt in and confirm their email before receiving updates. Each update includes an unsubscribe link.

Delivery jobs are stored in PostgreSQL and retried with backoff. Failed jobs can be retried from Settings. The local server runs a worker every 30 seconds. Delivery also starts immediately after relevant actions.

## Google Calendar

1. Enable the Google Calendar API in a Google Cloud project.
2. Create a Web application OAuth client. Register the exact redirect URI `APP_URL/api/auth/google/callback`.
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `TOKEN_ENCRYPTION_KEY`.
4. Generate the encryption key with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
5. In Settings, select **Connect Google Calendar** and grant calendar event access.

Scheduled interviews sync to the connected account's primary calendar. Rescheduling updates the event, and cancellation removes it. Existing upcoming interviews are queued when connecting. OAuth credentials are encrypted at rest. Disconnecting revokes the token when possible and leaves existing calendar events in place. Reconnect after changing the encryption key. Google may require OAuth consent verification before public use.

## Deployment

For Vercel, set `DATABASE_URL`, an HTTPS `APP_URL`, the email and Google variables, `TOKEN_ENCRYPTION_KEY` and a long random `CRON_SECRET`. Set `NODE_ENV=production` on other production hosts. Keep `DEV_EMAIL_LINKS` and `HIREFLOW_DEMO_MODE` false.

The scheduled endpoint is `GET /api/auth/worker` with `Authorization: Bearer <CRON_SECRET>`. The included Vercel cron runs every ten minutes. Vercel Hobby plans support daily cron schedules, so change the schedule to daily and use an external authenticated scheduler for timely retries, or use a plan that supports the included interval. A persistent server already runs the local worker. Monitor failed deliveries and worker execution in production.

The application retains the demo's limits of 28 jobs, 180 applications and ten PDF files of up to 1 MB per workspace. Before handling real applicant data at scale, review retention, access auditing, attachment scanning, backups and capacity limits. Candidate application tracking currently depends on the browser cookie.

## Tests

Run `npm test` for API, authorization, invitation, notification and calendar regression tests. External providers are mocked in the authentication tests. Run `npm run build` to build the client.

For optional isolated browser checks, install `playwright-core@1.56.1` with `npm install --no-save --package-lock=false playwright-core@1.56.1`, then run `node ui-check.cjs` and `node auth-ui-check.cjs`. Set `BROWSER_PATH` to a Chromium executable if Chrome is unavailable. These checks use in-memory databases.
