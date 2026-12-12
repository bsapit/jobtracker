// Job Tracker API. Storage is injected so it runs on Netlify Blobs in production
// and on an in-memory store for local testing.
import { SEED, LEGACY, SEED_VERSION } from "./seed.mjs";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

const MAX_FILE = 5 * 1024 * 1024; // 5 MB per document
const KINDS = new Set(["resume", "cover"]);
const clean = (v, n = 2000) => (typeof v === "string" ? v.slice(0, n) : "");

function normalize(j, existing) {
  const now = new Date().toISOString();
  return {
    id: existing?.id || j.id || crypto.randomUUID(),
    company: clean(j.company, 200),
    role: clean(j.role, 200),
    location: clean(j.location, 200),
    url: clean(j.url, 1000),
    status: clean(j.status, 40) || "Interested",
    applied: !!j.applied,
    appliedDate: clean(j.appliedDate, 20),
    pay: clean(j.pay, 100),
    closing: clean(j.closing, 100),
    found: clean(j.found, 20),
    notes: clean(j.notes, 10000),
    // file metadata is only ever changed by the file routes, never by the client
    resume: existing?.resume || null,
    cover: existing?.cover || null,
    created: existing?.created || now,
    updated: now,
  };
}

export function createHandler(getStore, env = process.env) {
  return async (req) => {
    const pass = env.JOBTRACKER_PASSCODE;
    if (pass && req.headers.get("x-passcode") !== pass) return json({ error: "unauthorized" }, 401);

    const meta = getStore("jobtracker-data");
    const files = getStore("jobtracker-files");
    const load = async () => (await meta.get("all", { type: "json" })) || [];
    const save = (list) => meta.setJSON("all", list);

    const parts = new URL(req.url).pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
    const [area, id, kind] = parts;
    const m = req.method;

    try {
      // The person's standing, general-purpose documents (not tied to any job)
      if (area === "master" && !id && m === "GET") return json((await meta.get("master", { type: "json" })) || {});
      if (area === "master" && KINDS.has(id)) {
        const info = (await meta.get("master", { type: "json" })) || {};
        if (m === "PUT") {
          const buf = await req.arrayBuffer();
          if (!buf.byteLength) return json({ error: "empty file" }, 400);
          if (buf.byteLength > MAX_FILE) return json({ error: "file over 5 MB" }, 413);
          const name = decodeURIComponent(req.headers.get("x-filename") || id);
          const type = req.headers.get("content-type") || "application/octet-stream";
          await files.set(`master/${id}`, buf, { metadata: { name, type } });
          info[id] = { name, type, size: buf.byteLength, uploaded: new Date().toISOString() };
          await meta.setJSON("master", info);
          return json(info);
        }
        if (m === "GET") {
          const r = await files.getWithMetadata(`master/${id}`, { type: "arrayBuffer" });
          if (!r) return json({ error: "no file" }, 404);
          return new Response(r.data, { headers: {
            "content-type": r.metadata?.type || "application/octet-stream",
            "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(r.metadata?.name || id)}`,
          } });
        }
        if (m === "DELETE") {
          await files.delete(`master/${id}`);
          delete info[id];
          await meta.setJSON("master", info);
          return json(info);
        }
      }

      if (area === "jobs" && !id && m === "GET") return json(await load());

      if (area === "jobs" && !id && m === "POST") {
        const body = await req.json();
        const list = await load();
        const i = list.findIndex((x) => x.id === body.id);
        const job = normalize(body, i >= 0 ? list[i] : null);
        if (i >= 0) list[i] = job;
        else list.unshift(job);
        await save(list);
        return json(job);
      }

      // One-time starter list. The version flag lives server-side so deleting jobs never re-seeds.
      // An older placeholder list is swapped out, but only the entries you never touched.
      if (area === "seed" && m === "POST") {
        const flag = await meta.get("seeded");
        if (flag === SEED_VERSION) return json({ seeded: false });
        let list = await load();
        if (flag) {
          const untouched = (j) => !j.applied && !j.resume && !j.cover && j.status === "Interested" &&
            LEGACY.some(([c, r, n]) => j.company === c && j.role === r && j.notes === n);
          list = list.filter((j) => !untouched(j));
        }
        await save([...SEED.map((j) => normalize(j, null)), ...list]);
        await meta.set("seeded", SEED_VERSION);
        return json({ seeded: true });
      }

      if (area === "jobs" && id === "bulk" && m === "PUT") {
        const body = await req.json();
        const list = await load();
        const added = (Array.isArray(body) ? body : []).map((j) => normalize({ ...j, id: undefined }, null));
        await save([...added, ...list]);
        return json({ added: added.length });
      }

      if (area === "jobs" && id && m === "DELETE") {
        const list = await load();
        const job = list.find((x) => x.id === id);
        if (!job) return json({ error: "not found" }, 404);
        await Promise.all([...KINDS].map((k) => files.delete(`${id}/${k}`)));
        await save(list.filter((x) => x.id !== id));
        return json({ ok: true });
      }

      if (area === "files" && id && KINDS.has(kind)) {
        const list = await load();
        const i = list.findIndex((x) => x.id === id);
        if (i < 0) return json({ error: "job not found" }, 404);

        if (m === "PUT") {
          const buf = await req.arrayBuffer();
          if (!buf.byteLength) return json({ error: "empty file" }, 400);
          if (buf.byteLength > MAX_FILE) return json({ error: "file over 5 MB" }, 413);
          const name = decodeURIComponent(req.headers.get("x-filename") || kind);
          const type = req.headers.get("content-type") || "application/octet-stream";
          await files.set(`${id}/${kind}`, buf, { metadata: { name, type } });
          list[i][kind] = { name, type, size: buf.byteLength, uploaded: new Date().toISOString() };
          list[i].updated = new Date().toISOString();
          await save(list);
          return json(list[i]);
        }
        if (m === "GET") {
          const r = await files.getWithMetadata(`${id}/${kind}`, { type: "arrayBuffer" });
          if (!r) return json({ error: "no file" }, 404);
          return new Response(r.data, {
            headers: {
              "content-type": r.metadata?.type || "application/octet-stream",
              "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(r.metadata?.name || kind)}`,
            },
          });
        }
        if (m === "DELETE") {
          await files.delete(`${id}/${kind}`);
          list[i][kind] = null;
          list[i].updated = new Date().toISOString();
          await save(list);
          return json(list[i]);
        }
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: String(e?.message || e) }, 500);
    }
  };
}
