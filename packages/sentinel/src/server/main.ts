/**
 * Entry point for both Railway services (same image, different ROLE):
 *   ROLE=sentinel  SENTINEL_MNEMONIC  -> live fleet + WebSocket stream + quarantine txs
 *   ROLE=release   OWNER_MNEMONIC     -> PQ-signed release / attack demo / escalation / auto-heal
 * Local: `pnpm --filter @opsonin/sentinel dev` (reads the repo-root .env).
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { loadConfig } from "./config.ts";
import { Chain } from "./chain.ts";
import { LiveFleet } from "./live.ts";
import { ReleaseService } from "./release.ts";

const cfg = loadConfig();
const chain = await Chain.create(cfg);
const started = new Date().toISOString();
/** Shared live fleet: minimum gap between outbreaks (any visitor), and the quarantine backlog that blocks a new one. */
const COMPROMISE_GAP_MS = 45_000;
const MAX_QUARANTINED_FOR_NEW = 15;

function originAllowed(origin: string | undefined) {
  if (cfg.allowedOrigins.includes("*")) return true;
  return !!origin && cfg.allowedOrigins.includes(origin);
}

function send(res: ServerResponse, status: number, body: unknown, origin?: string) {
  const h: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (origin && originAllowed(origin)) { h["access-control-allow-origin"] = origin; h["vary"] = "origin"; }
  else if (cfg.allowedOrigins.includes("*")) h["access-control-allow-origin"] = "*";
  res.writeHead(status, h).end(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
}

async function readJson(req: IncomingMessage): Promise<any> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) { size += (c as Buffer).length; if (size > 4096) throw new Error("too large"); chunks.push(c as Buffer); }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

const base = { role: cfg.role, network: cfg.chainId, evmChainId: cfg.evmChainId, registry: cfg.registry, account: { evm: chain.address, cosmos: chain.cosmos }, explorer: cfg.explorer, started };

if (cfg.role === "sentinel") {
  const fleet = new LiveFleet(chain, cfg);
  await fleet.start();
  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (req.method === "OPTIONS") return send(res, 204, {}, origin);
    if (req.url === "/health") {
      const w = await chain.window().catch(() => null);
      return send(res, 200, { ok: true, ...base, chain: fleet.chainStatus, window: w, counts: fleet.world.counts(), clients: wss.clients.size }, origin);
    }
    return send(res, 404, { error: "not found" }, origin);
  });
  const wss = new WebSocketServer({ server, maxPayload: 1024, verifyClient: (info: { origin: string }) => originAllowed(info.origin) });
  const perConn = new WeakMap<WebSocket, number>();
  wss.on("connection", (ws) => {
    const w = fleet.world;
    ws.send(JSON.stringify({ type: "hello", ...base, releaseUrl: cfg.releaseUrl, fleet: { n: w.n, cols: w.cfg.cols, rows: w.cfg.rows, spacing: w.cfg.spacing, hz: w.cfg.hz, seed: w.cfg.seed, fleetId: cfg.fleetId } }));
    if (fleet.lastWindow) ws.send(JSON.stringify(fleet.lastWindow));
    for (const e of fleet.recent) ws.send(JSON.stringify(e));
    ws.on("message", (raw) => {
      let m: any;
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (m?.type !== "compromise") return;
      const now = Date.now();
      if (now - (perConn.get(ws) ?? 0) < 20_000) return ws.send(JSON.stringify({ type: "refused", reason: "slow down: one compromise per 20 s per viewer" }));
      // The live fleet is shared by every visitor: one outbreak at a time, fleet-wide, so concurrent
      // visitors do not stack outbreaks past the sentinel cap and push the whole fleet into quarantine.
      const wait = Math.ceil((COMPROMISE_GAP_MS - (now - fleet.lastCompromiseAt)) / 1000);
      if (wait > 0) return ws.send(JSON.stringify({ type: "refused", reason: `Another visitor just started an outbreak on the shared live fleet. Try again in ${wait} s, or use Simulation.` }));
      if (fleet.infectedCount() > 0) return ws.send(JSON.stringify({ type: "refused", reason: "An outbreak is still being contained on the shared live fleet. Watch it, or use Simulation." }));
      if (fleet.quarantinedCount() > MAX_QUARANTINED_FOR_NEW) return ws.send(JSON.stringify({ type: "refused", reason: `${fleet.quarantinedCount()} robots are still quarantined. Release them (ML-DSA-87), or wait for the owner's auto-heal.` }));
      perConn.set(ws, now);
      fleet.compromise(typeof m.robot === "number" ? m.robot : undefined);
    });
  });
  fleet.on((e) => { const s = JSON.stringify(e); for (const c of wss.clients) if (c.readyState === 1) c.send(s); });
  setInterval(() => {
    if (!wss.clients.size) return;
    const s = JSON.stringify(fleet.frame());
    for (const c of wss.clients) if (c.readyState === 1 && c.bufferedAmount < 256_000) c.send(s);
  }, 100);
  server.listen(cfg.port, () => console.log(`sentinel listening on :${cfg.port} as ${chain.address} registry ${cfg.registry}`));
} else {
  const svc = new ReleaseService(chain, cfg);
  svc.startAutoHeal();
  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (req.method === "OPTIONS") {
      const h: Record<string, string> = { "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "600" };
      if (originAllowed(origin)) h["access-control-allow-origin"] = origin ?? "*";
      return res.writeHead(204, h).end();
    }
    try {
      if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true, ...base, window: await chain.window().catch(() => null), history: svc.history.slice(0, 10) }, origin);
      if (req.method !== "POST") return send(res, 404, { error: "not found" }, origin);
      const internal = !!cfg.internalToken && req.headers["x-internal-token"] === cfg.internalToken;
      if (!internal && !originAllowed(origin)) return send(res, 403, { error: "origin not allowed" });
      if (internal && req.url !== "/escalate") return send(res, 403, { error: "internal token only valid for /escalate" });
      const body = await readJson(req);
      const robots = svc.parseRobots(body.robots);
      if (!robots) return send(res, 400, { error: "robots must be 1-20 integer indices" }, origin);
      const out = req.url === "/release" ? await svc.release(robots) : req.url === "/attack" ? await svc.attack(robots) : req.url === "/escalate" ? await svc.escalate(robots) : null;
      if (!out) return send(res, 404, { error: "not found" }, origin);
      return send(res, (out as any).status ?? 200, out, origin);
    } catch (e) {
      console.error("request failed:", String(e).slice(0, 300));
      return send(res, 500, { error: "internal" }, origin);
    }
  });
  server.listen(cfg.port, () => console.log(`release service listening on :${cfg.port} as owner ${chain.address}`));
}
