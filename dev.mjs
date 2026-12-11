// Local preview: node dev.mjs  ->  http://localhost:8888  (in-memory storage, resets on restart)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createHandler } from "./lib/handler.mjs";

const mem = {};
const getStore = (name) => {
  const s = (mem[name] ||= new Map());
  return {
    get: async (k, o) => (s.has(k) ? (o?.type === "json" ? JSON.parse(s.get(k).v) : s.get(k).v) : null),
    setJSON: async (k, v) => void s.set(k, { v: JSON.stringify(v) }),
    set: async (k, v, o) => void s.set(k, { v, m: o?.metadata }),
    getWithMetadata: async (k) => (s.has(k) ? { data: s.get(k).v, metadata: s.get(k).m } : null),
    delete: async (k) => void s.delete(k),
  };
};
const handler = createHandler(getStore, process.env);

http.createServer(async (req, res) => {
  if (req.url.startsWith("/api/")) {
    const body = ["GET", "HEAD", "DELETE"].includes(req.method) ? undefined : await new Promise((r) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c))); });
    const out = await handler(new Request("http://localhost" + req.url, { method: req.method, headers: req.headers, body }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    return res.end(Buffer.from(await out.arrayBuffer()));
  }
  res.writeHead(200, { "content-type": "text/html" });
  res.end(await readFile(new URL("./public/index.html", import.meta.url)));
}).listen(8888, () => console.log("http://localhost:8888"));
