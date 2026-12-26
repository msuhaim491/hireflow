const express = require("express"),
  { randomBytes, createHash } = require("node:crypto"),
  edit = require("./store.cjs");
const app = express(),
  hash = (s) => createHash("sha256").update(s).digest("hex"),
  id = () => randomBytes(12).toString("hex");
const stages = [
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Hired",
  "Rejected",
];
function check(ok, msg, status = 400) {
  if (!ok) throw Object.assign(Error(msg), { status });
}
function field(x, max = 80) {
  check(
    typeof x === "string" && x.trim() && x.length <= max,
    "Missing or invalid field",
  );
  return x.trim();
}
function seed() {
  const jobs = [
    "Senior Product Designer",
    "Frontend Engineer",
    "Marketing Manager",
    "Backend Engineer",
    "Product Manager",
    "Android Developer",
    "Brand Designer",
    "Data Analyst",
  ].map((title, i) => ({
    title,
    id: id(),
    location: ["Remote", "Karachi", "Lahore"][i % 3],
    team: [
      "Design",
      "Engineering",
      "Marketing",
      "Engineering",
      "Product",
      "Engineering",
      "Design",
      "Analytics",
    ][i],
    type: "Full-time",
    open: true,
    description:
      "Join Forma Studio as a " +
      title +
      " to build tools for growing businesses. Work closely with design and engineering, own projects end to end and share what you learn. Bring two examples of your work.",
  }));
  const now = Date.now(),
    names = [
      "Olivia Bennett",
      "Ethan Carter",
      "Amara Khan",
      "Lucas Reed",
      "Sophia Chen",
      "Adam Wilson",
      "Maya Patel",
      "Noah Davis",
      "Zara Malik",
      "Liam Stone",
      "Emma Cole",
      "Ali Shah",
      "Grace Lee",
      "Omar Hassan",
      "Sarah James",
      "James Park",
      "Layla Moore",
      "Aria Scott",
      "Leo Cruz",
      "Sofia King",
      "Finn Hill",
      "Riya Roy",
      "Ray Kim",
      "Eva Ford",
    ];
  const people = [];
  let i = 0;
  [4, 7, 4, 8, 9, 5, 4, 6, 11, 7, 6, 8, 4, 3].forEach((count, d) => {
    for (let k = 0; k < count; k++, i++) {
      const stage =
        i < 8
          ? [0, 1, 2, 3, 0, 2, 1, 2][i]
          : [0, 0, 1, 2, 1, 0, 3, 4, 5, 0][i % 10];
      people.push({
        id: id(),
        name:
          names[i % names.length].split(" ")[0] +
          " " +
          names[(i + Math.floor(i / 24) * 5) % 24].split(" ")[1],
        email: "demo" + i + "@example.com",
        job: jobs[i % 8].id,
        stage: stages[stage],
        created: now - d * 86400000 - k * 2100000,
        slot: [2, 5, 7, 13, 23].includes(i)
          ? now + ([2, 5, 7, 13, 23].indexOf(i) * 90 + 60) * 60000
          : 0,
      });
    }
  });
  return { jobs, people, rev: 1, events: [], files: {} };
}
app.use(require("cookie-parser")(), express.json({ limit: "1500kb" }));
app.all(["/api", "/api/index", "/"], async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const write = req.method === "POST";
  check(write || req.method === "GET", "Invalid method", 405);
  if (write)
    check(
      req.get("x-hireflow") === "1" && req.is("application/json"),
      "Invalid request",
      403,
    );
  let token = req.cookies.hf;
  if (!/^[a-f0-9]{64}$/.test(token)) {
    token = randomBytes(32).toString("hex");
    res.cookie("hf", token, {
      httpOnly: true,
      secure: !!process.env.VERCEL,
      sameSite: "lax",
      maxAge: 2592000000,
    });
  }
  const owner = hash("workspace" + token),
    me = hash("candidate" + token),
    key = req.query.board || owner;
  check(typeof key === "string" && /^[a-f0-9]{64}$/.test(key), "Invalid board");
  const recruiter = owner === key && req.query.view !== "candidate";
  const b = req.body || {};
  const data = await edit(key, async (doc, validate) => {
    check(doc || key === owner, "Board not found", 404);
    const s = doc || seed(),
      { jobs, people, events, files } = s;
    if (req.query.cv) {
      const p = people.find((p) => p.id === req.query.cv);
      check(
        p && (recruiter || p.user === me) && files[p.id],
        "File unavailable",
        404,
      );
      return { out: { pdf: files[p.id] } };
    }
    if (!write && String(s.rev) === req.query.rev)
      return { out: { unchanged: true } };
    if (write) {
      check(Number.isInteger(b.rev),"Missing request revision",400);check(s.rev === b.rev, "Workspace changed. Refresh and retry.", 409);
      const job = jobs.find((j) => j.id === b.job),
        p = people.find((p) => p.id === b.person);
      let text, subject;
      if (b.action === "apply") {
        check(job?.open, "This job is closed");
        const email = field(b.email, 150).toLowerCase();
        check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Check your email");
        check(
          !people.some(
            (a) => a.job === b.job && (a.email === email || a.user === me),
          ),
          "Already applied to this job",
          409,
        );
        check(people.length < 180, "Demo limit reached");
        const a = {
          id: id(),
          name: field(b.name),
          user: me,
          email,
          job: b.job,
          created: Date.now(),
          stage: "Applied",
          slot: 0,
        };
        if (b.pdf) {
          check(
            typeof b.pdf === "string" &&
              b.pdf.length <= 1398104 &&
              /^JVBERi0[A-Za-z0-9+/]+=*$/.test(b.pdf) &&
              Buffer.from(b.pdf, "base64")
                .toString("latin1")
                .trimEnd()
                .endsWith("%%EOF"),
            "Choose a valid PDF under 1 MB",
          );
          check(Object.keys(files).length < 10, "Demo CV storage full");
          files[a.id] = b.pdf;
        }
        people.unshift(a);
        subject = me;
        text = a.name + " applied for " + job.title;
      } else {
        check(recruiter, "Recruiter access required", 403);
        if (b.action === "post") {
          check(jobs.length < 28, "Demo limit reached");
          const j = {
            id: id(),
            title: field(b.title),
            team: field(b.team),
            type: field(b.type),
            location: field(b.location),
            description: field(b.description, 2000),
            open: true,
          };
          jobs.unshift(j);
          text = "Posted " + j.title;
        } else if (b.action === "toggle" && job) {
          job.open = !job.open;
          text = (job.open ? "Reopened " : "Closed ") + job.title;
        } else if (p && b.action === "stage" && stages.includes(b.stage)) {
          p.stage = b.stage;
          if (p.stage !== "Interview") p.slot = 0;
          subject = p.user;
          text = p.name + " moved to " + p.stage;
        } else if (p && b.action === "schedule") {
          check(
            Number.isSafeInteger(b.slot) &&
              b.slot > Date.now() &&
              b.slot < Date.now() + 31536000000,
            "Choose a future date within one year",
          );
          check(
            !people.some(
              (a) =>
                a.id !== p.id && a.slot && Math.abs(a.slot - b.slot) < 1800000,
            ),
            "Another interview overlaps this time",
            409,
          );
          p.stage = "Interview";
          p.slot = b.slot;
          subject = p.user;
          text =
            "Interview scheduled for " +
            p.name +
            " · " +
            new Date(p.slot).toISOString().slice(0, 16).replace("T", " ") +
            " UTC";
        } else if (p && b.action === "cancel") {
          p.slot = 0;
          subject = p.user;
          text = "Interview cancelled for " + p.name;
        } else check(false, "Invalid action");
      }
      events.unshift({ text, subject, time: Date.now() });
      events.splice(60);
      s.rev++;
    }
    const rows = await validate(jobs, people);
    return {
      save: write || !doc ? s : null,
      out: {
        key,
        recruiter,
        rev: s.rev,
        jobs: jobs.filter(
          (j) =>
            recruiter ||
            j.open ||
            people.some((a) => a.user === me && a.job === j.id),
        ),
        people: rows
          .filter((a) => recruiter || a.user === me)
          .map(({ user, ...a }) => ({ ...a, cv: !!files[a.id] })),
        events: events
          .filter((a) => recruiter || a.subject === me)
          .map(({ text, time }) => ({ text, time })),
      },
    };
  });
  if (data.pdf)
    return res
      .type("application/pdf")
      .attachment("resume.pdf")
      .send(Buffer.from(data.pdf, "base64"));
  res.json(data);
});
app.use((e, req, res, next) => {
  if (!e.status) console.error(e.name, e.code, String(e.message).slice(0, 100));
  res
    .status(e.status || 500)
    .json({
      error:
        e.status && e.status < 500 && !e.type
          ? e.message
          : "Unable to process request. Try again.",
    });
});
module.exports = app;

