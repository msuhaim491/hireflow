const {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} = require("node:crypto");
const { transaction } = require("./store.cjs");
const random = () => randomBytes(32).toString("hex");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const demo = () => process.env.HIREFLOW_DEMO_MODE === "true";
const devLinks = () =>
  process.env.DEV_EMAIL_LINKS === "true" &&
  process.env.NODE_ENV !== "production" &&
  !process.env.VERCEL;
const mailReady = () =>
  !!(process.env.RESEND_API_KEY && process.env.FROM_EMAIL);
const googleReady = () =>
  !!(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.TOKEN_ENCRYPTION_KEY
  );
function baseUrl() {
  const url = new URL(process.env.APP_URL || "http://127.0.0.1:4173");
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
    if (!process.env.APP_URL || url.protocol !== "https:")
      throw Error("APP_URL must be an HTTPS origin");
  }
  if (url.pathname !== "/" || url.search || url.hash)
    throw Error("APP_URL must be an origin");
  return url.origin;
}
function fail(ok, message, status = 400) {
  if (!ok) throw Object.assign(Error(message), { status });
}
let schemaReady;
function ensure() {
  if (process.env.VERCEL && !process.env.DATABASE_URL)
    throw Object.assign(
      Error("Authentication requires DATABASE_URL on Vercel."),
      { status: 503 },
    );
  return (schemaReady ??= transaction(async (db) => {
    if (process.env.DATABASE_URL)
      await db.query("SELECT pg_advisory_xact_lock(173604112)");
    for (const sql of [
      "CREATE TABLE IF NOT EXISTS hf_users (id text primary key, email text unique not null)",
      "CREATE TABLE IF NOT EXISTS hf_workspaces (id text primary key, revision integer, state jsonb not null)",
      "CREATE TABLE IF NOT EXISTS hf_members (workspace text not null, user_id text references hf_users(id), role text not null, email_enabled boolean not null default true, primary key(workspace,user_id))",
      "CREATE TABLE IF NOT EXISTS hf_workspace_meta (workspace text primary key, name text not null)",
      "CREATE TABLE IF NOT EXISTS hf_sessions (token text primary key, user_id text references hf_users(id), workspace text not null, expires bigint not null)",
      "CREATE TABLE IF NOT EXISTS hf_tokens (token text primary key, kind text not null, email text, workspace text, role text, expires bigint not null)",
      "CREATE TABLE IF NOT EXISTS hf_oauth (state text primary key, session text not null, workspace text not null, verifier text not null, expires bigint not null)",
      "CREATE TABLE IF NOT EXISTS hf_calendar (workspace text primary key, credentials text not null)",
      "CREATE TABLE IF NOT EXISTS hf_candidate_consent (workspace text not null, person text not null, email text not null, primary key(workspace,person))",
      "CREATE TABLE IF NOT EXISTS hf_limits (key text primary key, count integer not null, expires bigint not null)",
      "CREATE TABLE IF NOT EXISTS hf_outbox (id text primary key, kind text not null, payload jsonb not null, attempts integer not null default 0, available bigint not null, lease bigint not null default 0, done boolean not null default false, error text)",
      "ALTER TABLE hf_outbox ADD COLUMN IF NOT EXISTS generation integer not null default 0",
    ])
      await db.query(sql);
  }).catch((e) => {
    schemaReady = undefined;
    throw e;
  }));
}
async function enqueue(db, kind, payload) {
  const id =
    kind === "calendar"
      ? hash(
          "calendar:" +
            payload.workspace +
            ":" +
            payload.person +
            ":" +
            payload.event,
        )
      : random();
  await db.query(
    "INSERT INTO hf_outbox(id,kind,payload,available) VALUES ($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, available=excluded.available, done=false, attempts=0, error=NULL, generation=hf_outbox.generation+1",
    [id, kind, JSON.stringify(payload), Date.now()],
  );
  return id;
}
async function rate(key, max, window = 900000) {
  const now = Date.now(),
    bucket = Math.floor(now / window);
  const row = await transaction(
    async (db) =>
      (
        await db.query(
          "INSERT INTO hf_limits(key,count,expires) VALUES ($1,1,$2) ON CONFLICT(key) DO UPDATE SET count=hf_limits.count+1 RETURNING count",
          [hash(key + ":" + bucket), (bucket + 1) * window],
        )
      ).rows[0],
  );
  fail(Number(row.count) <= max, "Too many attempts. Try again later.", 429);
}
async function session(req) {
  const token = req.cookies.hfs;
  if (!/^[a-f0-9]{64}$/.test(token || "")) return null;
  await ensure();
  return transaction(
    async (db) =>
      (
        await db.query(
          "SELECT s.user_id, s.workspace, u.email, m.role, m.email_enabled, COALESCE(w.name,'Workspace') AS workspace_name FROM hf_sessions s JOIN hf_users u ON u.id=s.user_id JOIN hf_members m ON m.user_id=s.user_id AND m.workspace=s.workspace LEFT JOIN hf_workspace_meta w ON w.workspace=s.workspace WHERE s.token=$1 AND s.expires>$2",
          [hash(token), Date.now()],
        )
      ).rows[0] || null,
  );
}
function encryptionKey() {
  const key = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY || "", "base64");
  fail(
    key.length === 32,
    "TOKEN_ENCRYPTION_KEY must be 32 random bytes encoded in base64.",
    503,
  );
  return key;
}
function encrypt(value) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function decrypt(value) {
  const buf = Buffer.from(value, "base64"),
    cipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      buf.subarray(0, 12),
    );
  cipher.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([cipher.update(buf.subarray(28)), cipher.final()]).toString(),
  );
}
async function requestJson(url, options) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw Error("Provider HTTP " + res.status);
  const body = await res.text();
  return body ? JSON.parse(body) : {};
}
async function sendMail(id, p) {
  if (!mailReady()) throw Error("Email provider not configured");
  await requestJson("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": id,
    },
    body: JSON.stringify({
      from: process.env.FROM_EMAIL,
      to: [p.to],
      subject: p.subject,
      text: p.text,
    }),
  });
}
async function calendarSync(p) {
  const record = await transaction(async (db) => {
    const c = (
      await db.query("SELECT credentials FROM hf_calendar WHERE workspace=$1", [
        p.workspace,
      ])
    ).rows[0];
    const w = (
      await db.query("SELECT state FROM hf_workspaces WHERE id=$1", [
        p.workspace,
      ])
    ).rows[0];
    return { c, w };
  });
  if (!record.c) return;
  let creds = decrypt(record.c.credentials);
  if (!creds.access_token || creds.expires_at < Date.now() + 60000) {
    const fresh = await requestJson("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        refresh_token: creds.refresh_token,
        grant_type: "refresh_token",
      }),
    });
    creds = {
      ...creds,
      ...fresh,
      expires_at: Date.now() + fresh.expires_in * 1000,
    };
    await transaction((db) =>
      db.query(
        "UPDATE hf_calendar SET credentials=$2 WHERE workspace=$1 AND credentials=$3",
        [p.workspace, encrypt(creds), record.c.credentials],
      ),
    );
  }
  const person = record.w?.state.people.find((a) => a.id === p.person);
  if (person)
    person.role = record.w.state.jobs.find((j) => j.id === person.job)?.title;
  const eventId = p.event || hash(p.workspace + ":" + p.person);
  const active =
    person?.slot &&
    (person.calendarEventId || hash(p.workspace + ":" + p.person)) === eventId;
  const url = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
  const headers = {
    Authorization: "Bearer " + creds.access_token,
    "Content-Type": "application/json",
  };
  const res = await fetch(url + "/" + eventId, {
    method: active ? "PUT" : "DELETE",
    headers,
    signal: AbortSignal.timeout(10000),
    ...(active ? { body: JSON.stringify(calendarEvent(person, eventId)) } : {}),
  });
  if (res.ok || (!active && [404, 410].includes(res.status))) return;
  if (active && res.status === 404) {
    await requestJson(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ id: eventId, ...calendarEvent(person, eventId) }),
    });
    return;
  }
  throw Error("Calendar HTTP " + res.status);
}
function calendarEvent(p) {
  return {
    summary: "Interview: " + p.name,
    description: "Hireflow interview for " + (p.role || "the role"),
    start: { dateTime: new Date(p.slot).toISOString() },
    end: { dateTime: new Date(p.slot + 1800000).toISOString() },
  };
}
async function drain(limit = 5, onlyId = null) {
  await ensure();
  for (let i = 0; i < limit; i++) {
    const job = await transaction(
      async (db) =>
        (
          await db.query(
            "UPDATE hf_outbox SET lease=$1, attempts=attempts+1 WHERE id=(SELECT id FROM hf_outbox WHERE NOT done AND attempts<8 AND available<=$2 AND lease<=$2 AND ($3::text IS NULL OR id=$3) ORDER BY available,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *",
            [Date.now() + 60000, Date.now(), onlyId],
          )
        ).rows[0],
    );
    if (!job) break;
    try {
      if (job.kind === "email") {
        const p = job.payload;
        const consent =
          !p.consentPerson ||
          (await transaction(
            async (db) =>
              (
                await db.query(
                  "SELECT 1 FROM hf_candidate_consent WHERE workspace=$1 AND person=$2 AND email=$3",
                  [p.workspace, p.consentPerson, p.to],
                )
              ).rows[0],
          ));
        if (consent && (!p.expires || p.expires > Date.now()))
          await sendMail(job.id, p);
      } else if (job.kind === "calendar") await calendarSync(job.payload);
      else throw Error("Unknown job");
      await transaction((db) =>
        db.query(
          "UPDATE hf_outbox SET done=(generation=$2),payload=CASE WHEN generation=$2 THEN '{}'::jsonb ELSE payload END,lease=0,error=NULL WHERE id=$1",
          [job.id, job.generation],
        ),
      );
    } catch (e) {
      await transaction((db) =>
        db.query(
          "UPDATE hf_outbox SET lease=0,available=CASE WHEN generation=$4 THEN $2 ELSE available END,error=CASE WHEN generation=$4 THEN $3 ELSE NULL END WHERE id=$1",
          [
            job.id,
            Date.now() + Math.min(3600000, 15000 * 2 ** job.attempts),
            String(e.message).slice(0, 100),
            job.generation,
          ],
        ),
      );
    }
  }
}
async function cleanup() {
  await ensure();
  await transaction(async (db) => {
    const now = Date.now();
    await db.query("DELETE FROM hf_tokens WHERE expires<=$1", [now]);
    await db.query("DELETE FROM hf_oauth WHERE expires<=$1", [now]);
    await db.query("DELETE FROM hf_sessions WHERE expires<=$1", [now]);
    await db.query("DELETE FROM hf_limits WHERE expires<=$1", [now]);
    await db.query("DELETE FROM hf_outbox WHERE done=true AND available<$1", [
      now - 7 * 86400000,
    ]);
  });
}
module.exports = {
  random,
  hash,
  demo,
  devLinks,
  mailReady,
  googleReady,
  baseUrl,
  fail,
  ensure,
  enqueue,
  rate,
  session,
  encrypt,
  decrypt,
  encryptionKey,
  requestJson,
  drain,
  cleanup,
};
