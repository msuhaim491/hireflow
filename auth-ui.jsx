import React, { useEffect, useState } from "react";

export async function authApi(path, body) {
  const res = await fetch(
    "/api/auth" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-hireflow": "1" },
          body: JSON.stringify(body),
        },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed.");
  return data;
}
const params = new URLSearchParams(location.search);
const reload = () => location.assign("/");

export function AuthRoot({ children }) {
  const [config, C] = useState(null),
    [user, U] = useState(null);
  const [error, E] = useState(""),
    [busy, B] = useState(false);
  const [sent, S] = useState(null);
  useEffect(() => {
    Promise.all([authApi("/config"), authApi("/me")])
      .then(([c, m]) => {
        C(c);
        U(m.user);
      })
      .catch((e) => E(e.message));
  }, []);
  async function run(fn) {
    B(true);
    E("");
    try {
      await fn();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  if (!config)
    return (
      <center>
        <h1>Hireflow</h1>
        <p>{error || "Loading workspace…"}</p>
        {error && <button onClick={() => location.reload()}>Retry</button>}
      </center>
    );
  const emailToken = params.get("email_token"),
    unsubscribe = params.get("unsubscribe");
  if (emailToken || unsubscribe)
    return (
      <center className="authbox">
        <h1>
          {unsubscribe
            ? "Stop application emails"
            : "Confirm application emails"}
        </h1>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await authApi(unsubscribe ? "/unsubscribe" : "/confirm-email", {
                token: unsubscribe || emailToken,
              });
              location.replace(
                "/?email_done=" + (unsubscribe ? "unsubscribed" : "confirmed"),
              );
            })
          }
        >
          {unsubscribe ? "Confirm unsubscribe" : "Confirm email notifications"}
        </button>
        <p className="error">{error}</p>
      </center>
    );
  if (params.has("email_done"))
    return (
      <center className="authbox">
        <h1>
          {params.get("email_done") === "unsubscribed"
            ? "Emails stopped"
            : "Email notifications confirmed"}
        </h1>
        <p>You can close this tab.</p>
      </center>
    );
  if (
    config.demo ||
    (params.has("board") && !params.has("invite") && !params.has("login_token"))
  )
    return children({ session: user, config });
  const token = params.get("login_token"),
    invite = params.get("invite");
  if (token)
    return (
      <center className="authbox">
        <h1>Sign in to Hireflow</h1>
        <p>Confirm this sign-in link to continue.</p>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await authApi("/verify", { token });
              location.replace(
                "/" + (invite ? "?invite=" + encodeURIComponent(invite) : ""),
              );
            })
          }
        >
          Confirm sign in
        </button>
        <p className="error">{error}</p>
      </center>
    );
  if (invite && user)
    return (
      <center className="authbox">
        <h1>Workspace invitation</h1>
        <p>Signed in as {user.email}</p>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await authApi("/accept", { token: invite });
              reload();
            })
          }
        >
          Accept invitation
        </button>
        <button
          className="outline"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await authApi("/logout", {});
              U(null);
            })
          }
        >
          Use another email
        </button>
        <p className="error">{error}</p>
      </center>
    );
  if (user) return children({ session: user, config });
  return (
    <center className="authbox">
      <h1>Hireflow</h1>
      <p>Sign in to your recruiting workspace with a secure email link.</p>
      {sent ? (
        <>
          <p>Check your email for a sign-in link.</p>
          {sent.devLink && (
            <a href={sent.devLink}>Open development sign-in link</a>
          )}
          <button className="outline" onClick={() => S(null)}>
            Send another link
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const email = new FormData(e.target).get("email");
            run(async () => S(await authApi("/login", { email, invite })));
          }}
        >
          <label>
            Work email
            <input
              name="email"
              type="email"
              required
              maxLength={150}
              autoComplete="email"
            />
          </label>
          <button
            className="primary"
            disabled={busy || !(config.email || config.devLinks)}
          >
            Send sign-in link
          </button>
          {!(config.email || config.devLinks) && (
            <p>Email delivery is not configured. See the setup guide.</p>
          )}
        </form>
      )}
      <p className="error">{error}</p>
    </center>
  );
}

export function Settings({ user, config }) {
  const [team, T] = useState(null),
    [spaces, W] = useState([]);
  const [error, E] = useState(""),
    [notice, N] = useState(""),
    [busy, B] = useState(false);
  const [devLink, L] = useState("");
  const admin = ["owner", "admin"].includes(user?.role);
  async function refresh() {
    const [t, w] = await Promise.all([
      authApi("/team"),
      authApi("/workspaces"),
    ]);
    T(t);
    W(w.workspaces);
  }
  useEffect(() => {
    refresh().catch((e) => E(e.message));
  }, []);
  async function act(path, body, message) {
    B(true);
    E("");
    N("");
    L("");
    try {
      const r = await authApi(path, body);
      if (r.url) {
        location.assign(r.url);
        return;
      }
      if (r.devLink) L(r.devLink);
      N(message || "Saved.");
      await refresh();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  if (!user) return null;
  const roles =
    user.role === "owner"
      ? ["admin", "recruiter", "viewer"]
      : ["recruiter", "viewer"];
  const editable = (r) => admin && roles.includes(r);
  return (
    <div className="settings">
      {error && <p className="error">{error}</p>}
      {notice && <p>{notice}</p>}
      {devLink && (
        <p>
          <a href={devLink}>Open development invitation link</a>
        </p>
      )}
      <article className="card">
        <h2>Account and workspace</h2>
        <p>
          {user.email} · {user.role}
        </p>
        {spaces.length > 1 && (
          <label>
            Switch workspace
            <select
              disabled={busy}
              value={user.workspace}
              onChange={async (e) => {
                try {
                  await authApi("/workspace", { workspace: e.target.value });
                  reload();
                } catch (err) {
                  E(err.message);
                }
              }}
            >
              {spaces.map((w) => (
                <option key={w.workspace} value={w.workspace}>
                  {w.name} · {w.role}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="outline"
          onClick={async () => {
            try {
              await authApi("/logout", {});
              reload();
            } catch (e) {
              E(e.message);
            }
          }}
        >
          Sign out
        </button>
        {admin && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const name = new FormData(e.target).get("name");
              try {
                await authApi("/rename", { name });
                location.reload();
              } catch (err) {
                E(err.message);
              }
            }}
          >
            <label>
              Workspace name
              <input
                name="name"
                required
                maxLength={80}
                defaultValue={user.workspaceName}
              />
            </label>
            <button className="outline">Save workspace name</button>
          </form>
        )}
        <label>
          <input
            type="checkbox"
            defaultChecked={user.emailEnabled}
            disabled={busy}
            onChange={(e) =>
              act(
                "/preferences",
                { emailEnabled: e.target.checked },
                "Email preference saved. Reload to refresh account settings.",
              )
            }
          />{" "}
          Email me about new applications
        </label>
      </article>
      <article className="card">
        <h2>Team members</h2>
        <p>
          Owners manage all roles. Admins manage recruiters and viewers. Viewers
          have read-only access.
        </p>
        {team?.members.map((m) => (
          <div className="row event" key={m.id}>
            <span>
              {m.email} · {m.role}
            </span>
            {editable(m.role) && (
              <select
                disabled={busy}
                value={m.role}
                onChange={(e) =>
                  act(
                    "/member",
                    { id: m.id, role: e.target.value },
                    "Role updated.",
                  )
                }
              >
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            )}
            {editable(m.role) && (
              <button
                className="text"
                disabled={busy}
                onClick={() => {
                  if (confirm("Remove this team member?"))
                    act(
                      "/member",
                      { id: m.id, role: "remove" },
                      "Member removed.",
                    );
                }}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        {admin && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.target);
              act(
                "/invite",
                { email: f.get("email"), role: f.get("role") },
                "Invitation created.",
              );
            }}
          >
            <label>
              Invite email
              <input type="email" name="email" required />
            </label>
            <label>
              Role
              <select name="role">
                {roles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <button className="primary" disabled={busy}>
              Invite member
            </button>
          </form>
        )}
        {team?.invites.map((i) => (
          <div className="row event" key={i.id}>
            <span>
              {i.email} · {i.role} · Pending
            </span>
            {editable(i.role) && (
              <button
                className="text"
                disabled={busy}
                onClick={() =>
                  act("/revoke", { id: i.id }, "Invitation revoked.")
                }
              >
                Revoke
              </button>
            )}
          </div>
        ))}
      </article>
      <article className="card">
        <h2>Google Calendar</h2>
        <p>
          {team?.calendar ? "Connected to the workspace." : "Not connected."}{" "}
          Scheduled interviews sync to the connected primary calendar.
        </p>
        {!config.google && <p>Google OAuth credentials are not configured.</p>}
        {admin && config.google && !team?.calendar && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => act("/google/start", {})}
          >
            Connect Google Calendar
          </button>
        )}
        {admin && team?.calendar && (
          <button
            className="outline"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  "Disconnect? Existing Google events will remain on the calendar.",
                )
              )
                act("/google/disconnect", {}, "Calendar disconnected.");
            }}
          >
            Disconnect calendar
          </button>
        )}
      </article>
      <article className="card">
        <h2>Email delivery</h2>
        <p>
          {config.email
            ? "Email provider configured."
            : "Email provider not configured."}
        </p>
        <p>Failed deliveries: {team?.failures || 0}</p>
        {admin && team?.failures > 0 && (
          <button
            className="outline"
            disabled={busy}
            onClick={() =>
              act("/retry", {}, "Failed deliveries queued for retry.")
            }
          >
            Retry failed deliveries
          </button>
        )}
      </article>
    </div>
  );
}
