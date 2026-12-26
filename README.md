# Hireflow

[Launch the live demo](https://hireflow-491.vercel.app/) · React 19 · Node.js · Express · PostgreSQL via PGlite

A small recruiting team can publish a role, review applicants on a six-stage Kanban board and schedule interviews. Applicants open a shared careers page and track their own progress. Each new browser gets a separate sample workspace.

![Recruiter overview with daily application volume and upcoming interviews](preview.png)

## Try both sides

1. Open **Jobs → Share careers page** and copy the link.
2. In a private window, open that link and apply with a fictional name and an example.org email. Attach a dummy PDF if desired.
3. Return to the first window. Open **Pipeline** and drag the new card into Screening, or use the stage selector.
4. Open the application and schedule a future interview. In the private window, check **My applications** and **Notifications**. Keep that browser session open throughout.

Use only fictional data. This is a portfolio sandbox. Cookie access expires after 30 days and clearing cookies loses access. Data may persist after access expires. No verified accounts, external email, calendar integration or malware scanning. Treat attachments as untrusted.

## Run locally

Use Node.js 24 and npm. From the repository root run

```sh
npm ci
npm run build
npm start
```

Open [localhost on port 4173](http://127.0.0.1:4173). Rebuild after client changes. The default PGlite database lives in the ignored hireflow-data directory. No external credentials are required.

## Test

```sh
npm test
```

The API tests use isolated in-memory PostgreSQL. Coverage includes permission boundaries, duplicate applications, file access, stale revisions, job closure and scheduling conflicts.

For the optional two-browser smoke test, install Google Chrome and run these commands in another terminal with the local server running. This creates sample records and replaces the local preview screenshots.

```sh
npm install --no-save --package-lock=false playwright-core@1.56.1
node smoke.cjs
```

## Architecture

- **Client** — React, Inter, Lucide icons, custom SVG charts, light and dark themes. Changes refresh across same-browser tabs using BroadcastChannel. Other sessions refresh on focus and poll every 20 seconds while visible.
- **API** — Express handles GET and POST at `/api`. A random HTTP-only cookie identifies the browser. A separate board URL grants application access. The server filters candidate results and checks ownership on each CV download.
- **Database** — The live demo runs embedded PostgreSQL (PGlite) for relational validation and joins. Vercel private Blob stores workspace snapshots with conditional writes. A revision check catches stale edits. Each interview lasts 30 minutes. Times are stored as Unix milliseconds and displayed in local time.
- **Deployment** — For Vercel use the root directory, build command `npm run build`, output `public` and a private Blob store connected to the project. Alternatively supply a server-side `DATABASE_URL` to use a standalone PostgreSQL database with table creation and temporary table privileges. This optional adapter needs separate integration testing.

## Demo boundaries

Each workspace allows 28 jobs, 180 applications including sample records and 10 PDF attachments up to 1 MB each. Snapshots trade scalability for a small, reproducible demo. For real hiring, add identity verification, workspace memberships, quotas, attachment scanning, data deletion and normalized persistent tables before collecting personal data.
