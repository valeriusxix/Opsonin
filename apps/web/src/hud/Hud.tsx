import { useStore, type TxEntry } from "../store.ts";
import { STATE_TEXT, STATE_GLYPH, ST, robotLabel, short, txUrl, REGISTRY, REPO_URL } from "../config.ts";
import { compromise, release, attack, escalate, setMode, setView, simSpeed } from "../data.ts";
import { frame } from "../store.ts";

const stateColor = ["text-cyan", "text-amber", "text-magenta", "text-membrane", "text-membrane", "text-mute"];

export function Header() {
  const mode = useStore((s) => s.mode);
  const conn = useStore((s) => s.conn);
  const chain = useStore((s) => s.chain);
  const live = mode === "live" && conn === "online";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="mr-auto">
        <h1 className="text-lg font-bold tracking-tight">Opsonin</h1>
        <p className="text-[12px] leading-tight text-mute">A stolen key can only stop robots. Only a post-quantum key can bring them back.</p>
      </div>
      <div role="group" aria-label="Data source" className="flex rounded-xl border border-line p-0.5">
        <button className={`btn !min-h-[36px] !border-0 ${mode === "live" ? "!bg-[#13303a]" : "!bg-transparent"}`} aria-pressed={mode === "live"} onClick={() => setMode("live")}>Live chain</button>
        <button className={`btn !min-h-[36px] !border-0 ${mode === "sim" ? "!bg-[#13303a]" : "!bg-transparent"}`} aria-pressed={mode === "sim"} onClick={() => setMode("sim")}>Simulation</button>
      </div>
      <span className={`badge ${live ? (chain === "degraded" ? "text-amber" : "text-membrane") : "text-amber"}`} aria-live="polite">
        {mode === "sim" ? `◌ offline simulation · no txs${simSpeed() > 1 ? ` · ${simSpeed()}× speed` : ""}` : conn === "online" ? (chain === "degraded" ? "▲ chain degraded" : "● qorechain-diana live") : conn === "connecting" ? "… connecting" : "✕ offline"}
      </span>
    </div>
  );
}

function HealthRing() {
  const c = useStore((s) => s.counts);
  const pct = c ? Math.round(c.operational * 100) : 100;
  const R = 34, L = 2 * Math.PI * R;
  return (
    <div className="flex items-center gap-4">
      <svg width="86" height="86" viewBox="0 0 86 86" aria-label={`Fleet operational ${pct} percent`}>
        <circle cx="43" cy="43" r={R} stroke="#1e2a36" strokeWidth="8" fill="none" />
        <circle cx="43" cy="43" r={R} stroke={pct > 80 ? "#3fd7ff" : pct > 50 ? "#ffb020" : "#ff4f8e"} strokeWidth="8" fill="none" strokeLinecap="round"
          strokeDasharray={`${(L * pct) / 100} ${L}`} transform="rotate(-90 43 43)" />
        <text x="43" y="47" textAnchor="middle" className="mono" fontSize="17" fill="#e6edf3">{pct}%</text>
      </svg>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
        <dt className="text-cyan">● Healthy</dt><dd className="mono text-right">{c?.healthy ?? "–"}</dd>
        <dt className="text-magenta">▲ Infected</dt><dd className="mono text-right">{c?.infected ?? "–"}</dd>
        <dt className="text-membrane">⬡ Quarantined</dt><dd className="mono text-right">{c?.quarantined ?? "–"}</dd>
        <dt className="text-mute">✕ Lost</dt><dd className="mono text-right">{c?.lost ?? "–"}</dd>
      </dl>
    </div>
  );
}

function Sparkline() {
  const h = useStore((s) => s.history);
  const mode = useStore((s) => s.mode);
  const n = useStore((s) => s.fleet?.n ?? 60);
  const W = 300, H = 56;
  const path = (xs: number[]) => xs.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(1, 179)) * W).toFixed(1)},${(H - 2 - (v / n) * (H - 6)).toFixed(1)}`).join("");
  return (
    <div>
      <div className="mb-1 flex justify-between"><span className="label">Infected over time</span>
        <span className="text-[11px] text-mute">{mode === "sim" ? <><span className="text-magenta">━ unprotected</span> · <span className="text-cyan">━ immune</span></> : "live fleet, last 3 min"}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-14 w-full" preserveAspectRatio="none" role="img" aria-label="Infected robots over time">
        <line x1="0" y1={H - 2} x2={W} y2={H - 2} stroke="#1e2a36" />
        {mode === "sim" && <path d={path(h.unprotected)} fill="none" stroke="#ff4f8e" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
        <path d={path(h.immune)} fill="none" stroke="#3fd7ff" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

function Authority() {
  const mode = useStore((s) => s.mode);
  const w = useStore((s) => s.window);
  const b = useStore((s) => s.budget);
  if (mode === "sim") return <p className="text-[12px] text-mute">Simulation: the same rules engine and authority cap run locally. Switch to <b>Live chain</b> to see the sentinel's real scoped EVM window.</p>;
  const qor = w ? (Number(w.remainingValue) / 1e6).toFixed(2) : "–";
  const mins = w ? Math.round((Number(w.remainingBlocks) * 1.03) / 60) : 0;
  return (
    <div className="grid grid-cols-2 gap-2 text-[12px]">
      <div className="card p-2">
        <div className="label">Sentinel authority</div>
        <div className="mono text-[15px]">{b ? `${b.remaining}/${b.cap}` : "20/20"}</div>
        <div className="text-mute">quarantines per ~60 s (contract cap)</div>
      </div>
      <div className="card p-2">
        <div className="label">Scoped EVM window</div>
        <div className="mono text-[15px]">{w ? `${w.remainingTxs} txs · ${qor} QOR` : "…"}</div>
        <div className="text-mute">{w ? `~${mins} min left · target ${short(w.allowedTargets[0] ?? REGISTRY, 4)} only` : "reading window…"}</div>
      </div>
      {b && b.overCap.length > 0 && (
        <div className="col-span-2 rounded-lg border border-amber/50 p-2 text-amber">
          ▲ Cap reached: {b.overCap.length} robot(s) wait for the owner.
          <button className="btn btn-danger mt-2 w-full" onClick={() => escalate(b.overCap)}>Owner escalation (quarantine past cap)</button>
        </div>
      )}
    </div>
  );
}

function quarantinedNow(): number[] {
  const out: number[] = [];
  for (let i = 0; i < frame.n; i++) if (frame.state[i] === ST.Quarantined) out.push(i);
  return out;
}

export function Actions() {
  const mode = useStore((s) => s.mode);
  const view = useStore((s) => s.view);
  const selected = useStore((s) => s.selected);
  const counts = useStore((s) => s.counts);
  const target = () => {
    const q = quarantinedNow();
    return selected !== null && q.includes(selected) ? [selected] : q;
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <button className="btn btn-danger" onClick={() => compromise(selected ?? undefined)}>☣ Compromise {selected !== null ? robotLabel(selected) : "a robot"}</button>
      <button className="btn btn-pq" disabled={!counts?.quarantined} onClick={() => release(target())}>⬡ Release (ML-DSA-87)</button>
      <button className="btn" disabled={mode === "sim" || !counts?.quarantined} onClick={() => attack(target().slice(0, 1))} title="The thief holds the owner's classical key, not the post-quantum key">🗝 Try stolen classical key</button>
      {mode === "sim" ? (
        <button className="btn btn-primary" aria-pressed={view === "unprotected"} onClick={() => setView(view === "immune" ? "unprotected" : "immune")}>
          View: {view === "immune" ? "Immune ⇄" : "Unprotected ⇄"}
        </button>
      ) : (
        <a className="btn" href={REPO_URL} target="_blank" rel="noreferrer">Source ↗</a>
      )}
    </div>
  );
}

function Inspector() {
  const sel = useStore((s) => s.selected);
  const incidents = useStore((s) => s.incidents);
  const txs = useStore((s) => s.txs);
  const set = useStore((s) => s.set);
  if (sel === null) return <p className="text-[12px] text-mute">Tap a robot to inspect it. Double-tap the floor to reset the camera.</p>;
  const s = frame.state[sel] ?? 0;
  const inc = incidents.find((i) => i.robot === sel);
  const tx = txs.find((t) => t.robots.includes(sel) && t.tx);
  return (
    <div className="card p-3 text-[13px]">
      <div className="flex items-center justify-between">
        <span className="mono font-semibold">{robotLabel(sel)}</span>
        <button className="text-mute underline" onClick={() => set({ selected: null })} aria-label="Close inspector">close</button>
      </div>
      <div className={stateColor[s]}>{STATE_GLYPH[s]} {STATE_TEXT[s]}</div>
      {inc && <div className="mt-1 text-mute">Rule hits: <span className="mono">{Object.entries(inc.hits).map(([k, v]) => `${k}×${v}`).join(" ")}</span> · risk {inc.score}</div>}
      {tx?.tx && <a className="mono mt-1 block text-cyan underline" href={txUrl(tx.tx)} target="_blank" rel="noreferrer">{tx.kind} tx {short(tx.tx)}</a>}
    </div>
  );
}

function Incidents() {
  const incidents = useStore((s) => s.incidents);
  return (
    <div>
      <div className="label mb-1">Incident reports</div>
      {incidents.length === 0 ? <p className="text-[12px] text-mute">No incidents yet. Compromise a robot to start an outbreak.</p> : (
        <ul className="space-y-1.5">
          {incidents.slice(0, 6).map((i, k) => (
            <li key={k} className="line-clamp-2 text-[12px] leading-snug text-slate-300"><span className="mono text-membrane">{i.label}</span> {i.text.replace(/^R-\d+ /, "")}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const statusStyle: Record<TxEntry["status"], string> = { pending: "text-amber", confirmed: "text-membrane", failed: "text-magenta", refused: "text-magenta", local: "text-mute" };

function TxLog() {
  const txs = useStore((s) => s.txs);
  return (
    <div>
      <div className="label mb-1">Transactions</div>
      {txs.length === 0 ? <p className="text-[12px] text-mute">Quarantine and release transactions appear here with explorer links (set the explorer to Testnet).</p> : (
        <ul className="space-y-1.5">
          {txs.slice(0, 10).map((t) => (
            <li key={t.key} className="text-[12px]">
              <div className="flex items-center gap-2">
                <span className={`badge ${statusStyle[t.status]}`}>{t.status}</span>
                <span className="font-semibold">{t.kind}</span>
                <span className="mono truncate text-mute">{t.robots.slice(0, 4).map(robotLabel).join(" ")}{t.robots.length > 4 ? ` +${t.robots.length - 4}` : ""}</span>
              </div>
              {t.tx && <a className="mono text-cyan underline" href={txUrl(t.tx)} target="_blank" rel="noreferrer">{short(t.tx, 8)}</a>}
              {t.note && <div className="text-mute">{t.note}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HowItWorks() {
  return (
    <details className="text-[12px] text-mute">
      <summary className="cursor-pointer select-none py-2 text-fg">How it works</summary>
      <ol className="list-decimal space-y-1 pl-5">
        <li>A rules engine (R1–R7) scores fleet telemetry. Over the threshold, the sentinel sends a <b>restrict-only</b> <span className="mono">quarantine</span> tx to <span className="mono">FleetRegistry</span>, from a scoped EVM window that can only call that contract and is rate-capped.</li>
        <li>Robots cache the on-chain quarantine set and refuse motion commands; <b>stop is always honoured</b>.</li>
        <li><b>Release</b> needs the owner's ML-DSA-87 signature, verified on chain by the <span className="mono">pqcVerify</span> precompile. A stolen classical key is refused.</li>
      </ol>
      <p className="mt-2">Robots and the worm are simulated (probabilistic model, no exploit code). Testnet only. Contract <a className="mono underline" href={`https://explore.qore.network/address/${REGISTRY}`} target="_blank" rel="noreferrer">{short(REGISTRY, 4)}</a>.</p>
    </details>
  );
}

export function PanelBody({ withActions = true }: { withActions?: boolean }) {
  return (
    <div className="space-y-4">
      <HealthRing />
      <Sparkline />
      {withActions && <Actions />}
      <Inspector />
      <Authority />
      <Incidents />
      <TxLog />
      <HowItWorks />
    </div>
  );
}

export function Toast() {
  const t = useStore((s) => s.toast);
  if (!t) return null;
  return <div role="status" className="card pointer-events-none fixed left-1/2 top-3 z-50 max-w-[92vw] -translate-x-1/2 px-4 py-2 text-[13px]">{t}</div>;
}
