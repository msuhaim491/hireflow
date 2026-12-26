process.env.NODE_ENV = "test";
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
const { test, after } = require("node:test"),
  assert = require("node:assert/strict");
const server = require("./api/index").listen(0, "127.0.0.1");
after(() => server.close());
function client() {
  let cookie = "";
  return async (url = "", body, status = 200) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api" + url,
      {
        headers: {
          cookie,
          "Content-Type": "application/json",
          "x-hireflow": "1",
        },
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
      },
    );
    cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
    assert.equal(res.status, status);
    return res.ok && url.includes("cv=") ? res.text() : res.json();
  };
}
const owner = client(),
  guest = client(),
  other = client();
let data, board, job, person;
test("post opening", async () => {
  data = await owner();
  data = await owner("", {
    action: "post",
    rev: data.rev,
    title: "Mobile Engineer",
    team: "Apps",
    location: "Remote",
    type: "Contract",
    description: "Kotlin",
  });
  job = data.jobs[0].id;
  board = "?board=" + data.key;
  assert.equal(data.jobs[0].title, "Mobile Engineer");
});
test("public board hides other people", async () =>
  assert.equal((await guest(board)).people.length, 0));
test("guest cannot close a job", () =>
  guest(board, { action: "toggle", job, rev: data.rev }, 403));
const apply = { action: "apply", name: "Demo User", email: "demo@example.org" };
test("invalid PDF rejected", () =>
  guest(board, { ...apply, rev: data.rev, job, pdf: "hello" }, 400));
test("submit with PDF and download", async () => {
  const pdf = "%PDF-1.4\n%%EOF";
  data = await guest(board, {
    ...apply,
    job,
    rev: data.rev,
    pdf: Buffer.from(pdf).toString("base64"),
  });
  person = data.people[0].id;
  assert.equal(await owner("?cv=" + person), pdf);
});
test("unrelated visitor denied PDF", () =>
  other(board + "&cv=" + person, undefined, 404));
test("duplicate rejected", () =>
  guest(board, { ...apply, job, rev: data.rev }, 409));
test("stale revision rejected", () =>
  owner("", { action: "toggle", job, rev: 1 }, 409));
test("move and schedule", async () => {
  data = await owner("", {
    rev: data.rev,
    action: "stage",
    person,
    stage: "Screening",
  });
  assert.equal((await guest(board)).people[0].stage, "Screening");
  data = await owner("", {
    rev: data.rev,
    action: "schedule",
    person,
    slot: Date.now() + 86400000,
  });
  assert.equal((await guest(board)).people[0].stage, "Interview");
});
test("overlap prevented", () =>
  owner(
    "",
    {
      action: "schedule",
      rev: data.rev,
      person: data.people.find((a) => a.id !== person).id,
      slot: data.people.find((a) => a.id === person).slot,
    },
    409,
  ));
test("cancel and close", async () => {
  data = await owner("", { action: "cancel", person, rev: data.rev });
  assert.equal(data.people.find((a) => a.id === person).slot, 0);
  data = await owner("", { action: "toggle", job, rev: data.rev });
  await other(board, { ...apply, job, rev: data.rev }, 400);
});
