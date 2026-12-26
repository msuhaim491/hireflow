const cloud = !!process.env.VERCEL;
const remote = process.env.DATABASE_URL;
let engine;
// Local Postgres or a managed PostgreSQL pool. On Vercel use transactional
// temporary tables and persist each isolated snapshot with an ETag check.
async function connect() {
  if (remote) return new (require("pg").Pool)({ connectionString: remote });
  const { PGlite } = require("@electric-sql/pglite");
  return PGlite.create(
    cloud || process.env.NODE_ENV === "test" ? undefined : "./hireflow-data",
  );
}
async function transaction(fn) {
  const db = await (engine ??= connect().catch((error) => {
    engine = undefined;
    throw error;
  }));
  if (!remote) return db.transaction(fn);
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
const blobMode = cloud && !remote;
const schema = `CREATE TABLE IF NOT EXISTS hf_workspaces (id text primary key, revision integer, state jsonb not null)`;
async function edit(key, fn) {
  let doc,
    etag,
    path = "workspaces/" + key + ".json";
  if (blobMode) {
    const file = await require("@vercel/blob").get(path, {
      access: "private",
      useCache: false,
    });
    if (file) {
      etag = file.blob.etag;
      doc = await new Response(file.stream).json();
    }
  }
  const { out, save } = await transaction(async (db) => {
    const q = (s, p) => db.query(s, p);
    if (!blobMode) {
      await q(schema);
      if (remote) await q("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
      doc = (await q("SELECT state FROM hf_workspaces WHERE id=$1", [key]))
        .rows[0]?.state;
    }
    const result = await fn(
      doc,
      async (jobs, people) => {
        await q(
          "CREATE TEMP TABLE openings (id text PRIMARY KEY, data jsonb) ON COMMIT DROP",
        );
        await q(
          "CREATE TEMP TABLE applications (id text PRIMARY KEY, job text REFERENCES openings(id), email text, data jsonb, UNIQUE(job,email)) ON COMMIT DROP",
        );
        await q(
          "INSERT INTO openings SELECT x->>'id', x FROM jsonb_array_elements($1::jsonb) x",
          [JSON.stringify(jobs)],
        );
        await q(
          "INSERT INTO applications SELECT x->>'id',x->>'job',lower(x->>'email'),x FROM jsonb_array_elements($1::jsonb) x",
          [JSON.stringify(people)],
        );
        return (
          await q(
            `SELECT a.data || jsonb_build_object('role',o.data->>'title') AS person FROM applications a JOIN openings o ON a.job=o.id ORDER BY (a.data->>'created')::bigint DESC,a.id`,
          )
        ).rows.map((r) => r.person);
      },
      db,
    );
    if (result.save && !blobMode)
      await q(
        "INSERT INTO hf_workspaces VALUES ($1,$2,$3) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,state=excluded.state",
        [key, result.save.rev, JSON.stringify(result.save)],
      );
    return result;
  });
  if (blobMode && save) {
    try {
      await require("@vercel/blob").put(path, JSON.stringify(save), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: !!etag,
        ifMatch: etag,
        contentType: "application/json",
      });
    } catch (e) {
      if (/Precondition|already exists/i.test(e.name + e.message))
        throw Object.assign(
          Error("Concurrent storage update. Refresh and retry."),
          {
            status: 409,
          },
        );
      throw e;
    }
  }
  return out;
}
module.exports = edit;
module.exports.transaction = transaction;
