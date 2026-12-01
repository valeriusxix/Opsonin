// Minimal static server for the built SPA (no dependencies). PORT is provided by Railway.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = join(import.meta.dirname, "dist");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".woff": "font/woff", ".json": "application/json", ".ico": "image/x-icon", ".txt": "text/plain" };
const security = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy": "default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://*.up.railway.app wss://*.up.railway.app; frame-ancestors 'none'",
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname === "/health") return res.writeHead(200, { "content-type": "text/plain" }).end("ok");
  let p = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!p.startsWith(root)) return res.writeHead(400).end();
  try { if ((await stat(p)).isDirectory()) p = join(p, "index.html"); } catch { p = join(root, "index.html"); }
  try {
    const body = await readFile(p);
    const ext = extname(p);
    const cache = p.includes(`${join("dist", "assets")}`) ? "public, max-age=31536000, immutable" : "no-cache";
    res.writeHead(200, { "content-type": types[ext] ?? "application/octet-stream", "cache-control": cache, ...security }).end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(Number(process.env.PORT ?? 8080), () => console.log("web listening on", process.env.PORT ?? 8080));
