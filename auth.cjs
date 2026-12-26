const express = require("express");
const { createHash, timingSafeEqual } = require("node:crypto");
const { transaction } = require("./store.cjs");
const s = require("./services.cjs");
const router = express.Router();
const emailField = (v) => {
  s.fail(
    typeof v === "string" &&
      v.length <= 150 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
    "Enter a valid email.",
  );
  return v.trim().toLowerCase();
};
const cookieOptions = () => ({
  httpOnly: true,
  secure: !!process.env.VERCEL || process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: 7 * 86400000,
});
async function requireSession(req) {
  const user = await s.session(req);
  s.fail(user, "Sign in required.", 401);
  return user;
}
async function manage(req) {
  const user = await requireSession(req);
  s.fail(
    ["owner", "admin"].includes(user.role),
    "Workspace administrator access required.",
    403,
  );
  return user;
}
const rate = s.rate;
router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (s.demo() && !["/config", "/me"].includes(req.path))
    return res
      .status(404)
      .json({ error: "Authentication is disabled in demo mode." });
  if (req.method === "POST") {
    try {
      s.fail(
        req.get("x-hireflow") === "1" && req.is("application/json"),
        "Invalid request.",
        403,
      );
      if (req.get("origin"))
        s.fail(req.get("origin") === s.baseUrl(), "Invalid origin.", 403);
    } catch (e) {
      return next(e);
    }
  }
  next();
});
router.get("/config", (req, res) =>
  res.json({
    demo: s.demo(),
    email: s.mailReady(),
    google: s.googleReady(),
    devLinks: s.devLinks(),
  }),
);
router.get("/me", async (req, res) => {
  if (s.demo()) return res.json({ demo: true, user: null });
  const u = await s.session(req);
  res.json({
    user: u
      ? {
          email: u.email,
          workspace: u.workspace,
          workspaceName: u.workspace_name,
          role: u.role,
          emailEnabled: u.email_enabled,
        }
      : null,
  });
});
router.post("/login", async (req, res) => {
  await s.ensure();
  const email = emailField(req.body.email);
  s.fail(
    s.mailReady() || s.devLinks(),
    "Email delivery is not configured.",
    503,
  );
  await rate("login-ip:" + req.ip, 20);
  await rate("login-email:" + email, 5);
  const token = s.random(),
    link = s.baseUrl() + "/?login_token=" + token;
  // Invite tokens are accepted separately after the recipient signs in.
  const invite =
    typeof req.body.invite === "string" &&
    /^[a-f0-9]{64}$/.test(req.body.invite)
      ? req.body.invite
      : "";
  const url = link + (invite ? "&invite=" + invite : "");
  let delivery;
  await transaction(async (db) => {
    await db.query(
      "INSERT INTO hf_tokens(token,kind,email,expires) VALUES ($1,'login',$2,$3)",
      [s.hash(token), email, Date.now() + 15 * 60000],
    );
    if (!s.devLinks())
      delivery = await s.enqueue(db, "email", {
        to: email,
        expires: Date.now() + 15 * 60000,
        subject: "Sign in to Hireflow",
        text: "Sign in using this link within 15 minutes:\n" + url,
      });
  });
  if (delivery) await s.drain(1, delivery);
  res.json({ ok: true, ...(s.devLinks() ? { devLink: url } : {}) });
});
router.post("/verify", async (req, res) => {
  await s.ensure();
  const token = req.body.token;
  s.fail(
    typeof token === "string" && /^[a-f0-9]{64}$/.test(token),
    "Invalid sign-in link.",
  );
  const sessionToken = s.random();
  await transaction(async (db) => {
    const t = (
      await db.query(
        "DELETE FROM hf_tokens WHERE token=$1 AND kind='login' AND expires>$2 RETURNING email",
        [s.hash(token), Date.now()],
      )
    ).rows[0];
    s.fail(t, "Sign-in link expired or already used.");
    const uid = s.random();
    const u = (
      await db.query(
        "INSERT INTO hf_users(id,email) VALUES ($1,$2) ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id",
        [uid, t.email],
      )
    ).rows[0];
    let member = (
      await db.query(
        "SELECT workspace FROM hf_members WHERE user_id=$1 ORDER BY workspace LIMIT 1",
        [u.id],
      )
    ).rows[0];
    if (!member) {
      member = { workspace: s.random() };
      await db.query(
        "INSERT INTO hf_members(workspace,user_id,role) VALUES ($1,$2,'owner')",
        [member.workspace, u.id],
      );
      await db.query(
        "INSERT INTO hf_workspace_meta(workspace,name) VALUES ($1,$2)",
        [member.workspace, t.email.split("@")[0] + "'s workspace"],
      );
    }
    await db.query(
      "INSERT INTO hf_sessions(token,user_id,workspace,expires) VALUES ($1,$2,$3,$4)",
      [s.hash(sessionToken), u.id, member.workspace, Date.now() + 7 * 86400000],
    );
  });
  res.cookie("hfs", sessionToken, cookieOptions()).json({ ok: true });
});
router.post("/confirm-email", async (req, res) => {
  await s.ensure();
  const token = req.body.token;
  s.fail(
    typeof token === "string" && /^[a-f0-9]{64}$/.test(token),
    "Invalid confirmation link.",
  );
  await transaction(async (db) => {
    const t = (
      await db.query(
        "DELETE FROM hf_tokens WHERE token=$1 AND kind='candidate' AND expires>$2 RETURNING email,workspace,role",
        [s.hash(token), Date.now()],
      )
    ).rows[0];
    s.fail(t, "Confirmation expired or already used.");
    await db.query(
      "INSERT INTO hf_candidate_consent(workspace,person,email) VALUES ($1,$2,$3) ON CONFLICT(workspace,person) DO UPDATE SET email=excluded.email",
      [t.workspace, t.role, t.email],
    );
  });
  res.json({ ok: true });
});
router.post("/confirm-email", async (req, res) => {
  await s.ensure();
  const token = req.body.token;
  s.fail(
    typeof token === "string" && /^[a-f0-9]{64}$/.test(token),
    "Invalid confirmation link.",
  );
  await transaction(async (db) => {
    const t = (
      await db.query(
        "DELETE FROM hf_tokens WHERE token=$1 AND kind='candidate' AND expires>$2 RETURNING email,workspace,role",
        [s.hash(token), Date.now()],
      )
    ).rows[0];
    s.fail(t, "Confirmation expired or already used.");
    await db.query(
      "INSERT INTO hf_candidate_consent(workspace,person,email) VALUES ($1,$2,$3) ON CONFLICT(workspace,person) DO UPDATE SET email=excluded.email",
      [t.workspace, t.role, t.email],
    );
  });
  res.json({ ok: true });
});
router.post("/unsubscribe", async (req, res) => {
  await s.ensure();
  const token = req.body.token;
  s.fail(
    typeof token === "string" && /^[a-f0-9]{64}$/.test(token),
    "Invalid unsubscribe link.",
  );
  await transaction(async (db) => {
    const t = (
      await db.query(
        "DELETE FROM hf_tokens WHERE token=$1 AND kind='unsubscribe' AND expires>$2 RETURNING workspace,role",
        [s.hash(token), Date.now()],
      )
    ).rows[0];
    s.fail(t, "Unsubscribe link expired or already used.");
    await db.query(
      "DELETE FROM hf_candidate_consent WHERE workspace=$1 AND person=$2",
      [t.workspace, t.role],
    );
    await db.query(
      "DELETE FROM hf_tokens WHERE workspace=$1 AND role=$2 AND kind IN ('candidate','unsubscribe')",
      [t.workspace, t.role],
    );
  });
  res.json({ ok: true });
});
router.post("/logout", async (req, res) => {
  await s.ensure();
  if (/^[a-f0-9]{64}$/.test(req.cookies.hfs || ""))
    await transaction((db) =>
      db.query("DELETE FROM hf_sessions WHERE token=$1", [
        s.hash(req.cookies.hfs),
      ]),
    );
  res.clearCookie("hfs", { path: "/" }).json({ ok: true });
});
router.get("/team", async (req, res) => {
  const u = await requireSession(req);
  const data = await transaction(async (db) => ({
    members: (
      await db.query(
        "SELECT u.id,u.email,m.role,m.email_enabled FROM hf_members m JOIN hf_users u ON u.id=m.user_id WHERE m.workspace=$1 ORDER BY u.email",
        [u.workspace],
      )
    ).rows,
    invites: ["owner", "admin"].includes(u.role)
      ? (
          await db.query(
            "SELECT token AS id,email,role,expires FROM hf_tokens WHERE workspace=$1 AND kind='invite' AND expires>$2",
            [u.workspace, Date.now()],
          )
        ).rows
      : [],
    calendar: !!(
      await db.query("SELECT workspace FROM hf_calendar WHERE workspace=$1", [
        u.workspace,
      ])
    ).rows[0],
    failures: Number(
      (
        await db.query(
          "SELECT count(*) AS n FROM hf_outbox WHERE payload->>'workspace'=$1 AND NOT done AND attempts>=8",
          [u.workspace],
        )
      ).rows[0].n,
    ),
  }));
  res.json(data);
});
async function lockedRole(db, u) {
  if (process.env.DATABASE_URL)
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "team:" + u.workspace,
    ]);
  return (
    await db.query(
      "SELECT role FROM hf_members WHERE workspace=$1 AND user_id=$2",
      [u.workspace, u.user_id],
    )
  ).rows[0]?.role;
}
function mayManage(actor, target) {
  return (
    (actor === "owner" && ["admin", "recruiter", "viewer"].includes(target)) ||
    (actor === "admin" && ["recruiter", "viewer"].includes(target))
  );
}
router.post("/invite", async (req, res) => {
  const u = await manage(req),
    email = emailField(req.body.email),
    role = req.body.role;
  s.fail(mayManage(u.role, role), "Cannot invite with that role.", 403);
  s.fail(
    s.mailReady() || s.devLinks(),
    "Email delivery is not configured.",
    503,
  );
  await rate("invite:" + u.workspace, 30);
  const token = s.random(),
    link = s.baseUrl() + "/?invite=" + token;
  let delivery;
  await transaction(async (db) => {
    const roleNow = await lockedRole(db, u);
    s.fail(mayManage(roleNow, role), "Permission changed.", 403);
    const exists = (
      await db.query(
        "SELECT 1 FROM hf_members m JOIN hf_users u ON u.id=m.user_id WHERE m.workspace=$1 AND u.email=$2",
        [u.workspace, email],
      )
    ).rows[0];
    s.fail(!exists, "This person is already a member.", 409);
    await db.query(
      "DELETE FROM hf_tokens WHERE workspace=$1 AND email=$2 AND kind='invite'",
      [u.workspace, email],
    );
    await db.query(
      "INSERT INTO hf_tokens(token,kind,email,workspace,role,expires) VALUES ($1,'invite',$2,$3,$4,$5)",
      [s.hash(token), email, u.workspace, role, Date.now() + 7 * 86400000],
    );
    if (!s.devLinks())
      delivery = await s.enqueue(db, "email", {
        workspace: u.workspace,
        to: email,
        expires: Date.now() + 7 * 86400000,
        subject: "Hireflow workspace invitation",
        text: "Sign in to accept your invitation:\n" + link,
      });
  });
  if (delivery) await s.drain(1, delivery);
  res.json({ ok: true, ...(s.devLinks() ? { devLink: link } : {}) });
});
router.post("/accept", async (req, res) => {
  const u = await requireSession(req),
    token = req.body.token;
  s.fail(
    typeof token === "string" && /^[a-f0-9]{64}$/.test(token),
    "Invalid invitation.",
  );
  await transaction(async (db) => {
    const t = (
      await db.query(
        "DELETE FROM hf_tokens WHERE token=$1 AND kind='invite' AND email=$2 AND expires>$3 RETURNING workspace,role",
        [s.hash(token), u.email, Date.now()],
      )
    ).rows[0];
    s.fail(t, "Invitation expired or belongs to another email.");
    await db.query(
      "INSERT INTO hf_members(workspace,user_id,role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
      [t.workspace, u.user_id, t.role],
    );
    await db.query("UPDATE hf_sessions SET workspace=$1 WHERE token=$2", [
      t.workspace,
      s.hash(req.cookies.hfs),
    ]);
  });
  res.json({ ok: true });
});
router.post("/member", async (req, res) => {
  const u = await manage(req),
    { id, role } = req.body;
  await transaction(async (db) => {
    const actor = await lockedRole(db, u);
    const target = (
      await db.query(
        "SELECT role FROM hf_members WHERE workspace=$1 AND user_id=$2",
        [u.workspace, id],
      )
    ).rows[0];
    s.fail(
      target &&
        mayManage(actor, target.role) &&
        (role === "remove" || mayManage(actor, role)),
      "Cannot change this member.",
      403,
    );
    if (role === "remove") {
      await db.query(
        "DELETE FROM hf_members WHERE workspace=$1 AND user_id=$2",
        [u.workspace, id],
      );
      await db.query(
        "DELETE FROM hf_sessions WHERE workspace=$1 AND user_id=$2",
        [u.workspace, id],
      );
    } else
      await db.query(
        "UPDATE hf_members SET role=$3 WHERE workspace=$1 AND user_id=$2",
        [u.workspace, id, role],
      );
  });
  res.json({ ok: true });
});
router.post("/revoke", async (req, res) => {
  const u = await manage(req);
  await transaction(async (db) => {
    const actor = await lockedRole(db, u);
    const t = (
      await db.query(
        "SELECT role FROM hf_tokens WHERE token=$1 AND workspace=$2 AND kind='invite'",
        [req.body.id, u.workspace],
      )
    ).rows[0];
    s.fail(t && mayManage(actor, t.role), "Cannot revoke invitation.", 403);
    await db.query("DELETE FROM hf_tokens WHERE token=$1", [req.body.id]);
  });
  res.json({ ok: true });
});
router.post("/preferences", async (req, res) => {
  const u = await requireSession(req);
  s.fail(typeof req.body.emailEnabled === "boolean", "Invalid preference.");
  await transaction((db) =>
    db.query(
      "UPDATE hf_members SET email_enabled=$3 WHERE workspace=$1 AND user_id=$2",
      [u.workspace, u.user_id, req.body.emailEnabled],
    ),
  );
  res.json({ ok: true });
});
router.post("/retry", async (req, res) => {
  const u = await manage(req);
  await transaction((db) =>
    db.query(
      "UPDATE hf_outbox SET attempts=0,available=$2,error=NULL WHERE payload->>'workspace'=$1 AND NOT done AND attempts>=8 AND lease<=$2",
      [u.workspace, Date.now()],
    ),
  );
  await s.drain(5);
  res.json({ ok: true });
});
router.get("/workspaces", async (req, res) => {
  const u = await requireSession(req);
  const rows = await transaction(
    async (db) =>
      (
        await db.query(
          "SELECT m.workspace,m.role,COALESCE(w.name,'Workspace') AS name FROM hf_members m LEFT JOIN hf_workspace_meta w ON w.workspace=m.workspace WHERE m.user_id=$1 ORDER BY m.workspace",
          [u.user_id],
        )
      ).rows,
  );
  res.json({ workspaces: rows });
});
router.post("/rename", async (req, res) => {
  const u = await manage(req),
    name = req.body.name;
  s.fail(
    typeof name === "string" &&
      name.trim().length > 0 &&
      name.trim().length <= 80,
    "Enter a workspace name up to 80 characters.",
  );
  await transaction(async (db) => {
    const role = await lockedRole(db, u);
    s.fail(["owner", "admin"].includes(role), "Permission changed.", 403);
    await db.query(
      "INSERT INTO hf_workspace_meta(workspace,name) VALUES ($1,$2) ON CONFLICT(workspace) DO UPDATE SET name=excluded.name",
      [u.workspace, name.trim()],
    );
  });
  res.json({ ok: true });
});
router.post("/workspace", async (req, res) => {
  const u = await requireSession(req);
  await transaction(async (db) => {
    const m = (
      await db.query(
        "SELECT 1 FROM hf_members WHERE workspace=$1 AND user_id=$2",
        [req.body.workspace, u.user_id],
      )
    ).rows[0];
    s.fail(m, "Workspace access denied.", 403);
    await db.query("UPDATE hf_sessions SET workspace=$1 WHERE token=$2", [
      req.body.workspace,
      s.hash(req.cookies.hfs),
    ]);
  });
  res.json({ ok: true });
});
router.post("/google/start", async (req, res) => {
  const u = await manage(req);
  s.fail(s.googleReady(), "Google Calendar is not configured.", 503);
  s.encryptionKey();
  const state = s.random(),
    verifier = s.random();
  await transaction((db) =>
    db.query(
      "INSERT INTO hf_oauth(state,session,workspace,verifier,expires) VALUES ($1,$2,$3,$4,$5)",
      [
        s.hash(state),
        s.hash(req.cookies.hfs),
        u.workspace,
        verifier,
        Date.now() + 600000,
      ],
    ),
  );
  const query = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: s.baseUrl() + "/api/auth/google/callback",
    response_type: "code",
    scope: "https://www.googleapis.com/auth/calendar.events",
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  res.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + query });
});
router.get("/google/callback", async (req, res) => {
  const u = await manage(req);
  s.fail(
    typeof req.query.state === "string" && typeof req.query.code === "string",
    "Google authorization was cancelled.",
  );
  const state = await transaction(
    async (db) =>
      (
        await db.query(
          "DELETE FROM hf_oauth WHERE state=$1 AND session=$2 AND workspace=$3 AND expires>$4 RETURNING verifier",
          [
            s.hash(req.query.state),
            s.hash(req.cookies.hfs),
            u.workspace,
            Date.now(),
          ],
        )
      ).rows[0],
  );
  s.fail(state, "Invalid or expired Google authorization.");
  const token = await s.requestJson("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: req.query.code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: s.baseUrl() + "/api/auth/google/callback",
      grant_type: "authorization_code",
      code_verifier: state.verifier,
    }),
  });
  s.fail(
    token.refresh_token,
    "Google did not return an offline token. Reconnect with consent.",
  );
  await transaction(async (db) => {
    await db.query(
      "INSERT INTO hf_calendar(workspace,credentials) VALUES ($1,$2) ON CONFLICT(workspace) DO UPDATE SET credentials=excluded.credentials",
      [
        u.workspace,
        s.encrypt({
          ...token,
          expires_at: Date.now() + token.expires_in * 1000,
        }),
      ],
    );
    const w = (
      await db.query("SELECT state FROM hf_workspaces WHERE id=$1", [
        u.workspace,
      ])
    ).rows[0];
    for (const p of w?.state.people || [])
      if (p.slot > Date.now())
        await s.enqueue(db, "calendar", {
          workspace: u.workspace,
          person: p.id,
          event: p.calendarEventId || s.hash(u.workspace + ":" + p.id),
        });
  });
  await s.drain();
  res.redirect(s.baseUrl() + "/?settings=integrations");
});
router.post("/google/disconnect", async (req, res) => {
  const u = await manage(req);
  const row = await transaction(
    async (db) =>
      (
        await db.query(
          "DELETE FROM hf_calendar WHERE workspace=$1 RETURNING credentials",
          [u.workspace],
        )
      ).rows[0],
  );
  if (row) {
    const creds = s.decrypt(row.credentials);
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token: creds.refresh_token || creds.access_token,
      }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
  }
  res.json({ ok: true });
});
router.get("/worker", async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const actual = req.get("authorization") || "",
    expected = "Bearer " + secret;
  s.fail(
    secret &&
      timingSafeEqual(
        Buffer.from(s.hash(actual)),
        Buffer.from(s.hash(expected)),
      ),
    "Unauthorized.",
    401,
  );
  await s.drain(10);
  await s.cleanup();
  res.json({ ok: true });
});
module.exports = { router, requireSession };
