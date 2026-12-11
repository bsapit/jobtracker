// Attach a resume / cover letter to a job in the live tracker.
// Usage: SITE=https://yoursite.netlify.app PASS=yourpasscode node upload.mjs <company> <role-or-"-"> <resume|cover> <file>
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";

const [company, role, kind, file] = process.argv.slice(2);
const { SITE, PASS = "" } = process.env;
if (!SITE || !file || !["resume", "cover"].includes(kind)) {
  console.error('Usage: SITE=https://... PASS=... node upload.mjs <company> <role|-> <resume|cover> <file>'); process.exit(1);
}
const H = { "x-passcode": PASS };
const jobs = await (await fetch(`${SITE}/api/jobs`, { headers: H })).json();
if (!Array.isArray(jobs)) { console.error("Could not load jobs:", jobs); process.exit(1); }
const has = (a, b) => a.toLowerCase().includes(b.toLowerCase());
const hits = jobs.filter((j) => has(j.company, company) && (role === "-" || has(j.role, role) || has(j.location, role)));
if (hits.length !== 1) { console.error(`${hits.length} matches for "${company}" / "${role}":`, hits.map((j) => `${j.company} | ${j.role}`)); process.exit(1); }
const types = { ".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".doc": "application/msword", ".txt": "text/plain" };
const r = await fetch(`${SITE}/api/files/${hits[0].id}/${kind}`, {
  method: "PUT", headers: { ...H, "x-filename": encodeURIComponent(basename(file)), "content-type": types[extname(file).toLowerCase()] || "application/octet-stream" },
  body: await readFile(file),
});
const out = await r.json();
if (!r.ok) { console.error("Upload failed:", out); process.exit(1); }
console.log(`Attached ${out[kind].name} (${out[kind].size} bytes) to ${out.company} | ${out.role}`);
