import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  BriefcaseBusiness,
  Users,
  PanelsTopLeft,
  CalendarDays,
  Bell,
  Plus,
  ArrowRight,
  ChevronRight,
  ChevronsUpDown,
  Search,
  Sun,
  Moon,
  Menu,
  X,
  Link2,
  Globe2,
  MapPin,
  Clock3,
  CalendarCheck2,
  UserCheck,
  Video,
  Building2,
  Check,
  ArrowUpRight,
  Download,
  SlidersHorizontal,
  Inbox,
  PanelLeft,
  Kanban,
  ChevronDown,
} from "lucide-react";
import "./style.css";
import { AuthRoot, Settings } from "./auth-ui.jsx";
const stages = [
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Hired",
  "Rejected",
];
const navigation = {
  Overview: LayoutDashboard,
  Jobs: BriefcaseBusiness,
  Candidates: Users,
  Pipeline: Kanban,
  Interviews: CalendarDays,
  Notifications: Bell,
  "Open roles": BriefcaseBusiness,
  "My applications": PanelsTopLeft,
  Settings: SlidersHorizontal,
};
const board = new URLSearchParams(location.search).get("board") || "";
const params = "?board=" + encodeURIComponent(board);
const date = (t) =>
  new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const time = (t) =>
  new Date(t).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const initials = (n) =>
  n
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
const Avatar = ({ name }) => (
  <span className={"avatar c" + ((name.charCodeAt(0) + name.length) % 6)}>
    {initials(name)}
  </span>
);
const Icon = ({ i: I, label, click }) => (
  <button className="icon" title={label} aria-label={label} onClick={click}>
    <I />
  </button>
);
function Graph({ values, small = false }) {
  const [focus, set] = useState(null);
  const w = small ? 86 : 600,
    h = small ? 32 : 170,
    top = small ? 2 : 10,
    max = Math.max(4, Math.ceil(Math.max(...values) / 4) * 4);
  const pts = values.map((v, i) => [
    (i * w) / (values.length - 1),
    h - (v / max) * (h - top),
  ]);
  const line = pts.reduce((s, [x, y], i) => {
    if (!i) return "M0 " + y;
    let [px, py] = pts[i - 1],
      m = (px + x) / 2;
    return s + " C" + m + " " + py + " " + m + " " + y + " " + x + " " + y;
  }, "");
  const gid = React.useId().replace(/[^a-z0-9]/gi, "");
  const label = (i) => {
    let d = new Date();
    d.setDate(d.getDate() + i - values.length + 1);
    return date(d);
  };
  const active = focus ?? values.indexOf(Math.max(...values));
  return (
    <div className={small ? "spark" : "graph"}>
      {!small &&
        [0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="gridline" style={{ top: i * 25 + "%" }}>
            <span>{max - (i * max) / 4}</span>
          </div>
        ))}
      <svg
        viewBox={"0 0 " + w + " " + h}
        preserveAspectRatio="none"
        onMouseMove={(e) => {
          if (!small) {
            let r = e.currentTarget.getBoundingClientRect();
            set(
              Math.max(
                0,
                Math.min(
                  values.length - 1,
                  Math.round(
                    ((e.clientX - r.left) / r.width) * (values.length - 1),
                  ),
                ),
              ),
            );
          }
        }}
        onMouseLeave={() => set(null)}
      >
        <defs>
          <linearGradient id={gid} x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".23" />
            <stop offset="100%" stopColor="currentColor" stopOpacity=".01" />
          </linearGradient>
        </defs>
        <path
          d={line + " L" + w + " " + h + " H0 Z"}
          fill={"url(#" + gid + ")"}
        />
        <path
          className="line"
          d={line}
          stroke="currentColor"
          strokeWidth={small ? 1.8 : 3}
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {!small && (
        <>
          {values.map(
            (v, i) =>
              (i % Math.ceil(values.length / 7) === 0 ||
                i === values.length - 1) && (
                <span
                  key={i}
                  className="tick"
                  style={{ left: (pts[i][0] / w) * 100 + "%" }}
                >
                  {label(i)}
                </span>
              ),
          )}
          <div
            className="marker"
            style={{
              left: (pts[active][0] / w) * 100 + "%",
              top: (pts[active][1] / h) * 100 + "%",
            }}
          >
            <b>{values[active]}</b>
          </div>
        </>
      )}
    </div>
  );
}
function Dialog({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <Icon i={X} label="Close" click={close} />
      </div>
      {children}
    </dialog>
  );
}
function App({ session, config }) {
  const [data, D] = useState(),
    [page, P] = useState(
      board
        ? "Open roles"
        : session && location.search.includes("settings=integrations")
          ? "Settings"
          : "Overview",
    ),
    [modal, M] = useState(""),
    [q, Q] = useState(""),
    [filter, F] = useState(""),
    [days, N] = useState(14),
    [dark, T] = useState(localStorage.mode === "night"),
    [menu, U] = useState(false),
    [msg, B] = useState(""),
    [err, E] = useState(""),
    [busy, W] = useState(false),
    [seen, S] = useState(0);
  const candidate = Boolean(
    board ||
    ["Open roles", "My applications"].includes(page) ||
    (page === "Notifications" && data && !data.recruiter),
  );
  const url = "/api" + params + "&view=" + (candidate ? "candidate" : "owner");
  const channel = useRef(),
    token = useRef(0),
    writing = useRef(false),
    submitting = useRef(false);
  const seenKey = data
    ? "hireflow-seen:" +
      data.key +
      ":" +
      (data.recruiter ? "recruiter" : "candidate")
    : "";
  useEffect(() => {
    S(seenKey ? Number(localStorage.getItem(seenKey)) || 0 : 0);
  }, [seenKey]);
  function go(p) {
    if (writing.current) return;
    const nextCandidate = Boolean(board || ["Open roles", "My applications"].includes(p) ||
      (p === "Notifications" && candidate));
    if (candidate !== nextCandidate) {
      ++token.current;
      D(null);
    }
    P(p);
    U(false);
    Q("");
    F("");
    close();
  }
  function close() {
    M("");
    E("");
  }
  async function load(body, recovery = false) {
    if (!body && writing.current && !recovery) return;
    const n = ++token.current;
    try {
      const r = await fetch(
        url +
          (!body && data ? "&rev=" + data.rev + "&scope=" + data.scope : ""),
        body
          ? {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-hireflow": "1",
              },
              body: JSON.stringify({ ...body, rev: data.rev }),
            }
          : {},
      );
      const a = await r.json();
      if (!r.ok) throw Error(a.error || "Connection failed");
      if (n === token.current && !a.unchanged) D(a);
      if (body) {
        close();
        B("Changes saved");
        channel.current?.postMessage("refresh");
      }
    } catch (e) {
      if (n === token.current) {
        E(e.message);
        if (body) load(undefined, true);
      }
    } finally {
      if (body) {
        writing.current = false;
        W(false);
      }
    }
  }
  function save(body) {
    if (writing.current || !data) return;
    writing.current = true;
    W(true);
    E("");
    return load(body);
  }
  useEffect(() => {
    const c = (channel.current = new BroadcastChannel("hireflow"));
    return () => c.close();
  }, []);
  useEffect(() => {
    if (busy) return;
    let refresh = () => {
      if (!document.hidden) load();
    };
    if (!data) load();
    const c = channel.current;
    c.onmessage = refresh;
    const interval = setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(interval);
      c.onmessage = null;
      window.removeEventListener("focus", refresh);
    };
  }, [url, data?.rev, busy]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.mode = dark ? "night" : "day";
  }, [dark]);
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => B(""), 2600);
      return () => clearTimeout(t);
    }
  }, [msg]);
  useEffect(() => {
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        if (!writing.current) M("Search");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (
      data &&
      /^[a-f0-9]{24}$/.test(modal) &&
      !data.people.some((p) => p.id === modal) &&
      !data.jobs.some((j) => j.id === modal)
    )
      M("");
  }, [data, modal]);
  const brand = (
    <strong className="brand">
      <span>
        <i />
        <i />
        <i />
      </span>
      Hireflow
    </strong>
  );
  if (!data)
    return (
      <center>
        {brand}
        <p>{err || "Opening workspace…"}</p>
        {err && <button onClick={() => location.reload()}>Retry</button>}
      </center>
    );
  const { people, jobs, events, canWrite } = data;
  const active = jobs.filter((j) => j.open),
    slots = people
      .filter((a) => a.slot > Date.now())
      .sort((a, b) => a.slot - b.slot);
  const list = people.filter(
    (a) =>
      (a.name + " " + a.role + " " + a.email)
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (!filter || a.stage === filter || a.job === filter),
  );
  const roles = jobs.filter(
    (j) =>
      (!candidate || j.open) &&
      (j.title + " " + j.team + " " + j.location)
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const person = people.find((a) => a.id === modal),
    job = jobs.find((j) => j.id === modal);
  const unread = events.filter((a) => a.time > seen).length;
  const notify = () => {
    if (writing.current) return;
    go("Notifications");
    const latest = Math.max(0, ...events.map((a) => a.time));
    localStorage.setItem(seenKey, String(latest));
    S(latest);
  };
  const series = (arr, n = days) =>
    Array.from({ length: n }, (_, i) => {
      let d = new Date();
      d.setDate(d.getDate() + i - n + 1);
      return arr.filter(
        (a) => new Date(a.created).toDateString() === d.toDateString(),
      ).length;
    });
  const empty = (
    <div className="empty">
      <Inbox />
      Nothing here yet
    </div>
  );
  const link = location.origin + "/?board=" + data.key;
  const stage = (a) => (
    <span className={"badge c" + stages.indexOf(a.stage)}>{a.stage}</span>
  );
  const profile = (a) => (
    <span className="who">
      <Avatar name={a.name} />
      <span>
        <b>{a.name}</b>
        <small>{a.role}</small>
      </span>
    </span>
  );
  const schedule = (arr) =>
    arr.length
      ? arr.map((a) => (
          <button className="meeting" key={a.id} onClick={() => M(a.id)}>
            <span className="day">
              {date(a.slot).split(" ")[0]}
              <b>{new Date(a.slot).getDate()}</b>
            </span>
            {profile(a)}
            <span className="hour">
              {time(a.slot)}
              <small>30 min</small>
            </span>
          </button>
        ))
      : empty;
  const table = (arr) =>
    arr.length ? (
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Candidate</th>
              <th>Position</th>
              <th>Stage</th>
              <th>Applied</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {arr.map((a) => (
              <tr key={a.id} onClick={() => M(a.id)}>
                <td>
                  <button className="who">
                    <Avatar name={a.name} />
                    <b>{a.name}</b>
                  </button>
                </td>
                <td>{a.role}</td>
                <td>{stage(a)}</td>
                <td>{date(a.created)}</td>
                <td>
                  <ChevronRight />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      empty
    );
  const view = (p) => (
    <button className="text" onClick={() => go(p)}>
      View all <ArrowRight />
    </button>
  );
  const post = (
    <button className="primary" onClick={() => M("Post a job")}>
      <Plus />
      Post a job
    </button>
  );
  const input = (
    <label className="search">
      <Search />
      <input
        type="search"
        placeholder="Search…"
        value={q}
        onChange={(e) => Q(e.target.value)}
      />
    </label>
  );
  async function submit(e) {
    e.preventDefault();
    if (submitting.current || writing.current) return;
    submitting.current = true;
    const fields = Object.fromEntries(new FormData(e.target));
    try {
      if (job) {
        const file = fields.file;
        if (file.size > 1048576) return E("Maximum PDF size is 1 MB.");
        let pdf = "";
        if (file.size) {
          pdf = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result.split(",")[1]);
            r.onerror = r.onabort = () =>
              reject(Error("Unable to read the PDF. Select it again."));
            r.readAsDataURL(file);
          });
        }
        await save({
          action: "apply",
          job: job.id,
          name: fields.name,
          email: fields.email,
          pdf,
          notifyEmail: fields.notifyEmail === "on",
        });
      } else if (person)
        await save({
          action: "schedule",
          person: person.id,
          slot: new Date(fields.slot).getTime(),
        });
      else await save({ action: "post", ...fields });
    } catch (error) {
      E(error.message || "Unable to submit the form.");
    } finally {
      submitting.current = false;
    }
  }
  const submitButton = (label) => (
    <button disabled={busy} className="primary">
      {busy ? "Saving…" : label}
    </button>
  );
  const field = (label, name, type = "text") => (
    <label>
      {label}
      <input
        name={name}
        type={type}
        required
        maxLength={type === "email" ? 150 : 80}
      />
    </label>
  );
  return (
    <>
      {menu && <div className="shade" onClick={() => U(false)} />}
      <aside className={menu ? "show" : ""}>
        {brand}
        <button className="company" onClick={() => M("Workspace")}>
          <span className="building">
            <Building2 />
          </span>
          <span>
            <b>{data.workspaceName}</b>
            <small>{candidate ? "Candidate" : "Recruiter"} workspace</small>
          </span>
          <ChevronsUpDown />
        </button>
        <h5>{candidate ? "Careers" : "Workspace"}</h5>
        {(candidate
          ? ["Open roles", "My applications", "Notifications"]
          : [
              "Overview",
              "Jobs",
              "Candidates",
              "Pipeline",
              "Interviews",
              "Notifications",
              ...(session ? ["Settings"] : []),
            ]
        ).map((p) => {
          let I = navigation[p];
          return (
            <button
              key={p}
              className={page === p ? "nav active" : "nav"}
              onClick={() => (p === "Notifications" ? notify() : go(p))}
            >
              <I />
              {p}
              {p === "Jobs" && <em>{active.length}</em>}
              {p === "Notifications" && unread > 0 && <em>{unread}</em>}
            </button>
          );
        })}
        <div className="bottom">
          {!board && (
            <button
              className="nav"
              onClick={() => go(candidate ? "Overview" : "Open roles")}
            >
              <Globe2 />
              {candidate ? "Recruiter view" : "Candidate portal"}
              <ArrowUpRight />
            </button>
          )}
          <button className="nav" onClick={() => T(!dark)}>
            {dark ? <Sun /> : <Moon />}
            {dark ? "Light" : "Dark"} mode
          </button>
          <button className="user" onClick={() => M("Workspace")}>
            <Avatar name={candidate ? "Guest User" : "Suhaim M"} />
            <span>
              <b>{candidate ? "Guest" : session ? session.email : "Suhaim"}</b>
              <small>
                {candidate
                  ? "Candidate"
                  : session
                    ? session.role
                    : "Hiring manager"}
              </small>
            </span>
            <ChevronsUpDown />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <button className="mobile" onClick={() => U(true)} aria-label="Menu">
            <Menu />
          </button>
          <span className="crumb">
            <PanelLeft /> {candidate ? "Careers" : "Workspace"} <ChevronRight />
          </span>
          <b>{page}</b>
          <div className="grow" />
          <button className="find" onClick={() => M("Search")}>
            <Search />
            <span>Search</span>
            <kbd>Ctrl K</kbd>
          </button>
          <Icon
            i={dark ? Sun : Moon}
            label="Change theme"
            click={() => T(!dark)}
          />
          <button className="icon" aria-label="Notifications" onClick={notify}>
            <Bell />
            {!!unread && <i />}
          </button>
          <Avatar name={candidate ? "Guest User" : "Suhaim M"} />
        </header>
        <section key={page}>
          <div className="row title">
            <div>
              <h1>{page === "Overview" ? "Hiring overview" : page}</h1>
              <p>
                {
                  {
                    Overview: session
                      ? "Here is your hiring activity."
                      : "Welcome back, Suhaim. Here’s your hiring activity.",
                    Jobs: "Manage openings and share your careers page.",
                    Candidates: "Review applicants and update their stage.",
                    Pipeline: "Drag a card or open it to change stage.",
                    Interviews: "Upcoming interviews in your local time.",
                    Notifications: "Latest activity in this workspace.",
                    "Open roles":
                      "Explore opportunities at " + data.workspaceName + ".",
                    "My applications":
                      "Track your applications in this browser.",
                  }[page]
                }
              </p>
            </div>
            {canWrite && ["Overview", "Jobs"].includes(page) && post}
            {canWrite && page === "Interviews" && (
              <button className="primary" onClick={() => go("Candidates")}>
                Select candidate
              </button>
            )}
          </div>
          {err && !modal && <p className="error">{err}</p>}
          {page === "Overview" && (
            <>
              <div className="metrics">
                {[
                  ["Open jobs", active.length, BriefcaseBusiness, "Jobs"],
                  ["Total candidates", people.length, Users, "Candidates"],
                  ["Interviews", slots.length, CalendarDays, "Interviews"],
                  [
                    "Hired",
                    people.filter((a) => a.stage === "Hired").length,
                    UserCheck,
                    "Pipeline",
                  ],
                ].map(([label, n, I, p], i) => (
                  <button
                    key={label}
                    title={
                      [
                        "Applications to active jobs",
                        "Applications received",
                        "Applications now in interview",
                        "Applications now hired",
                      ][i] + " by application date · 10 days"
                    }
                    className={"card stat s" + i}
                    onClick={() => go(p)}
                  >
                    <span className="metric">
                      <span className={"tile c" + [0, 1, 3, 4][i]}>
                        <I />
                      </span>
                      {label}
                    </span>
                    <div className="row">
                      <strong>{n}</strong>
                      <Graph
                        small
                        values={series(
                          people.filter((a) =>
                            !i
                              ? jobs.find((j) => j.id === a.job)?.open
                              : i === 1
                                ? true
                                : i === 2
                                  ? a.stage === "Interview"
                                  : a.stage === "Hired",
                          ),
                          10,
                        )}
                      />
                    </div>
                  </button>
                ))}
              </div>
              <div className="split">
                <article className="card chart">
                  <div className="row">
                    <h2>Application trends</h2>
                    <select
                      aria-label="Date range"
                      value={days}
                      onChange={(e) => N(+e.target.value)}
                    >
                      <option value="14">Last 14 days</option>
                      <option value="7">Last 7 days</option>
                    </select>
                  </div>
                  <p className="legend">
                    <i />
                    {series(people).reduce((a, b) => a + b, 0)} applications
                  </p>
                  <Graph values={series(people)} />
                </article>
                <article className="card">
                  <div className="row">
                    <h2>Upcoming interviews</h2>
                    {view("Interviews")}
                  </div>
                  {schedule(slots.slice(0, 3))}
                </article>
              </div>
              <article className="card">
                <div className="row">
                  <h2>Recent candidates</h2>
                  {view("Candidates")}
                </div>
                {table(people.slice(0, 5))}
              </article>
            </>
          )}
          {["Candidates", "Jobs", "Pipeline", "Open roles"].includes(page) && (
            <div className="tools">
              {input}
              {["Candidates", "Pipeline"].includes(page) && (
                <select
                  aria-label="Filter"
                  value={filter}
                  onChange={(e) => F(e.target.value)}
                >
                  <option value="">
                    All {page === "Candidates" ? "stages" : "jobs"}
                  </option>
                  {page === "Candidates"
                    ? stages.map((s) => <option key={s}>{s}</option>)
                    : jobs.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.title}
                        </option>
                      ))}
                </select>
              )}
              {page === "Jobs" && (
                <button
                  className="outline"
                  onClick={() => M("Share careers page")}
                >
                  <Link2 />
                  Share careers page
                </button>
              )}
            </div>
          )}
          {page === "Candidates" && (
            <article className="card">{table(list)}</article>
          )}
          {page === "Interviews" && (
            <article className="card">{schedule(slots)}</article>
          )}
          {page === "My applications" &&
            (people.length
              ? people.map((a) => (
                  <button
                    className="card row"
                    key={a.id}
                    onClick={() => M(a.id)}
                  >
                    {profile(a)}
                    {stage(a)}
                  </button>
                ))
              : empty)}
          {page === "Pipeline" && (
            <div className="kanban">
              {stages.map((s, i) => {
                let group = list.filter((a) => a.stage === s);
                return (
                  <div
                    className="lane"
                    key={s}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      save({
                        action: "stage",
                        person: e.dataTransfer.getData("text/plain"),
                        stage: s,
                      });
                    }}
                  >
                    <b className={"badge c" + i}>
                      {s} · {group.length}
                    </b>
                    {group.map((a) => (
                      <button
                        key={a.id}
                        draggable={canWrite}
                        onDragStart={(e) =>
                          e.dataTransfer.setData("text/plain", a.id)
                        }
                        onClick={() => M(a.id)}
                        className="card"
                      >
                        {profile(a)}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
          {["Jobs", "Open roles"].includes(page) && (
            <div className="roles">
              {roles.length
                ? roles.map((j) => (
                    <button
                      key={j.id}
                      className="card role"
                      onClick={() => M(j.id)}
                    >
                      <div className="row">
                        <span className="tile c0">
                          <BriefcaseBusiness />
                        </span>
                        <span className={"badge c" + (j.open ? 4 : 5)}>
                          {j.open ? "Open" : "Closed"}
                        </span>
                      </div>
                      <h2>{j.title}</h2>
                      <p>
                        {j.team} · {j.type}
                      </p>
                      <div className="row">
                        <span>
                          <MapPin />
                          {j.location}
                        </span>
                        <b>
                          {candidate
                            ? people.some((a) => a.job === j.id)
                              ? "Applied"
                              : "View role →"
                            : people.filter((a) => a.job === j.id).length +
                              " candidates"}
                        </b>
                      </div>
                    </button>
                  ))
                : empty}
            </div>
          )}
          {page === "Notifications" && (
            <article className="card">
              {events.length
                ? events.map((a, i) => (
                    <div key={i} className="row event">
                      {a.text}
                      <small>
                        {date(a.time)} · {time(a.time)}
                      </small>
                    </div>
                  ))
                : empty}
            </article>
          )}
          {page === "Settings" && session && (
            <Settings user={session} config={config} />
          )}
        </section>
      </main>
      {modal && (
        <Dialog
          title={person ? "Application details" : job ? job.title : modal}
          close={close}
        >
          {modal === "Workspace" && (
            <>
              {session && !candidate ? (
                <>
                  <p>
                    Signed in as {session.email} · {session.role}
                  </p>
                  <button className="primary" onClick={() => go("Settings")}>
                    Workspace settings
                  </button>
                </>
              ) : config.demo ? (
                <>
                  <h3>Forma Studio · Portfolio demo</h3>
                  <p>
                    This browser holds your access for 30 days. Use fictional
                    data only. Clearing cookies loses access. A shared board
                    lets applicants track their own progress.
                  </p>
                </>
              ) : (
                <p>Application access is saved in this browser. Clearing cookies removes access to your applications.</p>
              )}
              {!board && (
                <button
                  className="primary"
                  onClick={() => go(candidate ? "Overview" : "Open roles")}
                >
                  {candidate ? "Recruiter view" : "Candidate portal"}
                </button>
              )}
            </>
          )}
          {modal === "Search" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const term = e.target.elements.term.value;
                go(candidate ? "Open roles" : "Candidates");
                Q(term);
              }}
            >
              <label>
                {candidate
                  ? "Search openings"
                  : "Find candidates by name, email or role"}
                <input autoFocus name="term" required />
              </label>
              <button className="primary">Search</button>
            </form>
          )}
          {modal === "Share careers page" && (
            <>
              <p>Share this link with applicants to view open roles.</p>
              <input readOnly value={link} onFocus={(e) => e.target.select()} />
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    close();
                    B("Link copied");
                  } catch {
                    E("Select and copy the link above");
                  }
                }}
              >
                Copy link
              </button>
            </>
          )}
          {modal === "Post a job" && (
            <form onSubmit={submit}>
              {field("Job title", "title")}
              {field("Department", "team")}
              {field("Location", "location")}
              <label>
                Employment type
                <select name="type">
                  <option>Full-time</option>
                  <option>Part-time</option>
                  <option>Contract</option>
                  <option>Internship</option>
                </select>
              </label>
              <label>
                Job description
                <textarea name="description" required maxLength={2000} />
              </label>
              {submitButton("Publish job")}
            </form>
          )}
          {job && (
            <>
              <b>
                {job.team} · {job.location} · {job.type}
              </b>
              <p>{job.description}</p>
              {candidate ? (
                people.some((a) => a.job === job.id) ? (
                  <button
                    className="outline"
                    onClick={() => go("My applications")}
                  >
                    View my application
                  </button>
                ) : (
                  <form onSubmit={submit}>
                    <h3>Apply for this role</h3>
                    <small>
                      Your application is shared with the hiring team.
                    </small>
                    {field("Full name", "name")}
                    {field("Email", "email", "email")}
                    {!config.demo && config.email && (
                      <label>
                        <input type="checkbox" name="notifyEmail" />
                        Email me about application updates
                      </label>
                    )}
                    <label>
                      CV · PDF up to 1 MB (optional)
                      <input type="file" accept=".pdf" name="file" />
                    </label>
                    {submitButton("Submit application")}
                  </form>
                )
              ) : canWrite ? (
                <div className="tools">
                  <button
                    className="primary"
                    onClick={() => {
                      go("Pipeline");
                      F(job.id);
                    }}
                  >
                    View pipeline
                  </button>
                  <button
                    className="outline"
                    disabled={busy}
                    onClick={() => save({ action: "toggle", job: job.id })}
                  >
                    {job.open ? "Close" : "Reopen"} job
                  </button>
                </div>
              ) : null}
            </>
          )}
          {person && (
            <>
              {profile(person)}
              <p>
                {person.email} · Applied {date(person.created)}
              </p>
              {stage(person)}
              {person.cv && (
                <a href={url + "&cv=" + person.id}>
                  <Download /> Download CV
                </a>
              )}
              {person.slot > 0 && (
                <p>
                  Interview · {date(person.slot)} at {time(person.slot)} (local
                  time)
                </p>
              )}
              {!candidate && canWrite && (
                <>
                  <label>
                    Move to stage
                    <select
                      disabled={busy}
                      value={person.stage}
                      onChange={(e) =>
                        save({
                          action: "stage",
                          person: person.id,
                          stage: e.target.value,
                        })
                      }
                    >
                      {stages.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <form onSubmit={submit}>
                    {field(
                      "Interview · 30 minutes, local time",
                      "slot",
                      "datetime-local",
                    )}
                    {submitButton(
                      person.slot ? "Reschedule" : "Schedule interview",
                    )}
                  </form>
                  {!!person.slot && (
                    <button
                      className="text"
                      onClick={() =>
                        save({ action: "cancel", person: person.id })
                      }
                    >
                      Cancel interview
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {err && <p className="error">{err}</p>}
        </Dialog>
      )}
      {msg && (
        <div className="toast">
          <Check />
          {msg}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <AuthRoot>{(props) => <App {...props} />}</AuthRoot>,
);
