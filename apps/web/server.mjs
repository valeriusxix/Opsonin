// Minimal static server for the built SPA (no dependencies). PORT is provided by Railway.
// Text assets are compressed (brotli, else gzip) once and kept in memory.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

const root = join(import.meta.dirname, "dist");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".woff": "font/woff", ".json": "application/json", ".ico": "image/x-icon", ".txt": "text/plain" };
const compressible = new Set([".html", ".js", ".css", ".svg", ".json", ".txt"]);
const security = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy": "default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://*.up.railway.app wss://*.up.railway.app; frame-ancestors 'none'",
};

/** path -> { br, gz } (files under dist/ never change while the server runs). */
const cache = new Map();
function encoded(p, body, enc) {
  let c = cache.get(p);
  if (!c) { c = {}; cache.set(p, c); }
  if (enc === "br") {
    if (!c.br) c.br = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: body.length } });
    return c.br;
  }
  if (!c.gz) c.gz = gzipSync(body, { level: 9 });
  return c.gz;
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/health") return res.writeHead(200, { "content-type": "text/plain" }).end("ok");
  let p = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!p.startsWith(root)) return res.writeHead(400).end();
  try { if ((await stat(p)).isDirectory()) p = join(p, "index.html"); } catch { p = join(root, "index.html"); }
  try {
    let body = await readFile(p);
    const ext = extname(p);
    const cacheControl = p.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache";
    const headers = { "content-type": types[ext] ?? "application/octet-stream", "cache-control": cacheControl, vary: "accept-encoding", ...security };
    const accept = String(req.headers["accept-encoding"] ?? "");
    if (compressible.has(ext) && body.length > 1024) {
      const enc = /\bbr\b/.test(accept) ? "br" : /\bgzip\b/.test(accept) ? "gzip" : null;
      if (enc) { body = encoded(p, body, enc === "br" ? "br" : "gz"); headers["content-encoding"] = enc; }
    }
    res.writeHead(200, headers).end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(Number(process.env.PORT ?? 8080), () => console.log("web listening on", process.env.PORT ?? 8080));
