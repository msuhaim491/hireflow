process.env.NODE_ENV = "test";
delete process.env.HIREFLOW_DEMO_MODE;
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
process.env.DEV_EMAIL_LINKS = "true";
process.env.APP_URL = "http://127.0.0.1:4173";
process.env.RESEND_API_KEY = "test";
process.env.FROM_EMAIL = "Hireflow <test@example.org>";
process.env.GOOGLE_CLIENT_ID = "test";
process.env.GOOGLE_CLIENT_SECRET = "test";
process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const realFetch = global.fetch,
  sent = [],
  calendar = [];
global.fetch = async (url, options = {}) => {
  const u = String(url);
  if (u === "https://api.resend.com/emails") {
    sent.push(JSON.parse(options.body));
    return Response.json({ id: "mail" });
  }
  if (u === "https://oauth2.googleapis.com/token") {
    return Response.json({
      access_token: "access",
      refresh_token: "refresh",
      expires_in: 3600,
    });
  }
  if (u.startsWith("https://www.googleapis.com/calendar/")) {
    calendar.push({ url: u, method: options.method, body: options.body });
    if (options.method === "PUT") return new Response("", { status: 404 });
    return Response.json({ id: "event" });
  }
  return realFetch(url, options);
};
const app = require("./backend.cjs");
const server = app.listen(0, "127.0.0.1");
after(() => {
  global.fetch = realFetch;
  server.close();
});
function client() {
  const cookies = new Map();
  return async (path, body, expected = 200) => {
    const res = await realFetch(
      "http://127.0.0.1:" + server.address().port + path,
      {
        method: body === undefined ? "GET" : "POST",
        redirect: "manual",
        headers: {
          cookie: [...cookies].map(([k, v]) => k + "=" + v).join("; "),
          ...(body === undefined
            ? {}
            : { "Content-Type": "application/json", "x-hireflow": "1" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
    );
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";"),
        i = pair.indexOf("=");
      cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const result = res.status === 302 ? {} : await res.json();
    assert.equal(res.status, expected, path + ": " + JSON.stringify(result));
    return result;
  };
}
async function login(c, email, invite) {
  const r = await c("/api/auth/login", { email, invite });
  const token = new URL(r.devLink).searchParams.get("login_token");
  await c("/api/auth/verify", { token });
  await c("/api/auth/verify", { token }, 400);
}
test("authenticated workspace, invitations, permissions and calendar sync", async () => {
  const owner = client(),
    member = client(),
    applicant = client(),
    stranger = client();
  await stranger("/api", undefined, 401);
  await login(owner, "owner@example.org");
  let state = await owner("/api");
  assert.equal(state.canWrite, true);
  assert.equal(state.jobs.length, 0);
  state = await owner("/api", {
    action: "post",
    rev: state.rev,
    title: "Engineer",
    team: "Engineering",
    type: "Full-time",
    location: "Remote",
    description: "Build products",
  });
  const job = state.jobs[0].id,
    board = "?board=" + state.key;
  const invite = await owner("/api/auth/invite", {
    email: "viewer@example.org",
    role: "viewer",
  });
  const token = new URL(invite.devLink).searchParams.get("invite");
  await login(stranger, "stranger@example.org");
  await stranger("/api/auth/accept", { token }, 400);
  await login(member, "viewer@example.org", token);
  await member("/api/auth/accept", { token });
  let view = await member("/api");
  assert.equal(view.canWrite, false);
  await member("/api", { action: "toggle", job, rev: view.rev }, 403);
  await member(
    "/api/auth/invite",
    { email: "x@example.org", role: "admin" },
    403,
  );
  await stranger("/api/auth/workspace", { workspace: state.key }, 403);
  await client()("/api/auth/workspace", { workspace: state.key }, 401);
  const team = await owner("/api/auth/team");
  const viewer = team.members.find((m) => m.email === "viewer@example.org");
  await owner("/api/auth/member", { id: viewer.id, role: "recruiter" });
  view = await member("/api");
  assert.equal(view.canWrite, true);
  const start = await owner("/api/auth/google/start", {});
  const authUrl = new URL(start.url);
  assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
  await owner(
    "/api/auth/google/callback?code=test&state=" +
      authUrl.searchParams.get("state"),
    undefined,
    302,
  );
  let publicState = await applicant("/api" + board);
  publicState = await applicant("/api" + board, {
    action: "apply",
    rev: publicState.rev,
    job,
    name: "Applicant",
    email: "applicant@example.org",
    notifyEmail: true,
  });
  const person = publicState.people[0].id;
  await require("./services.cjs").drain(20);
  const confirmation = sent.find(
    (m) => m.subject === "Confirm Hireflow email notifications",
  );
  assert.ok(confirmation);
  const confirmToken = new URL(
    confirmation.text.match(/https?:\/\/\S+/)[0],
  ).searchParams.get("email_token");
  await applicant("/api/auth/confirm-email", { token: confirmToken });
  state = await owner("/api");
  state = await owner("/api", {
    action: "schedule",
    rev: state.rev,
    person,
    slot: Date.now() + 86400000,
  });
  await require("./services.cjs").drain(20);
  assert.ok(calendar.some((c) => c.method === "POST"));
  const update = sent.find(
    (m) => m.subject === "Your Hireflow application was updated",
  );
  assert.ok(update);
  const unsub = new URL(
    update.text.match(/https?:\/\/\S+\?unsubscribe=\S+/)[0],
  ).searchParams.get("unsubscribe");
  await applicant("/api/auth/unsubscribe", { token: unsub });
  const oldEvent = state.people.find((p) => p.id === person).calendarEventId;
  state = await owner("/api", { action: "cancel", rev: state.rev, person });
  await require("./services.cjs").drain(20);
  assert.ok(calendar.some((c) => c.method === "DELETE"));
  assert.equal(
    sent.filter((m) => m.subject === "Your Hireflow application was updated")
      .length,
    1,
  );
  state = await owner("/api", { action: "schedule", rev: state.rev, person, slot: Date.now() + 172800000 });
  assert.notEqual(state.people.find((p) => p.id === person).calendarEventId, oldEvent);
  await require("./services.cjs").drain(20);
  await owner("/api/auth/member", { id: viewer.id, role: "remove" });
  await member("/api", undefined, 401);
});

test("email sign-in delivers a single-use link through the provider", async () => {
  delete process.env.DEV_EMAIL_LINKS;
  try {
    const c = client();
    const response = await c("/api/auth/login", { email: "mail-login@example.org" });
    assert.equal(response.devLink, undefined);
    const mail = sent.find((m) => m.subject === "Sign in to Hireflow" && m.to.includes("mail-login@example.org"));
    assert.ok(mail);
    const token = new URL(mail.text.match(/https?:\/\/\S+/)[0]).searchParams.get("login_token");
    await c("/api/auth/verify", { token });
    await c("/api/auth/verify", { token }, 400);
    assert.equal((await c("/api/auth/me")).user.email, "mail-login@example.org");
  } finally {
    process.env.DEV_EMAIL_LINKS = "true";
  }
});
