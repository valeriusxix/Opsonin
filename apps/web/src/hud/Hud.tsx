import { useStore, frame, type TxEntry } from "../store.ts";
import { STATE_TEXT, STATE_GLYPH, ST, robotLabel, short, txUrl, addressUrl, REGISTRY, REPO_URL, SPENDING_RULE_TX_URL } from "../config.ts";
import { compromise, release, attack, escalate, setMode, setView, simSpeed, DEMO_KEY_NOTE } from "../data.ts";
import { LogoMark } from "./Logo.tsx";

const stateTone = ["text-fg", "text-smolder", "text-ember", "text-ice", "text-ice", "text-mute"];

function quarantinedNow(): number[] {
  const out: number[] = [];
  for (let i = 0; i < frame.n; i++) if (frame.state[i] === ST.Quarantined) out.push(i);
  return out;
}

// ---------------------------------------------------------------- top bar

export function StatusPill() {
  const mode = useStore((s) => s.mode);
  const conn = useStore((s) => s.conn);
  const chain = useStore((s) => s.chain);
  const replayAt = useStore((s) => s.replayAt);
  const live = mode === "live" && conn === "online" && chain !== "degraded";
  const text = mode === "sim"
    ? `Simulation · no txs${simSpeed() > 1 ? ` · ${simSpeed()}×` : ""}`
    : mode === "replay" ? `Offline replay${replayAt ? ` · ${replayAt.slice(0, 10)}` : ""}`
    : conn === "online" ? (chain === "degraded" ? "Chain degraded" : "qorechain-diana live") : conn === "connecting" ? "Connecting" : "Offline";
  return (
    <span className="pill pill-line pill-sm !cursor-default gap-2.5" aria-live="polite" title={mode === "replay" ? "A recording of the live chain: every tx shown is real and already confirmed; nothing is sent." : mode === "sim" ? "Local simulation: nothing is sent to chain." : undefined}>
      <span className={`live-dot ${live ? "" : "ember-dot"}`} aria-hidden />
      <span className="display text-[10.5px] tracking-[.14em]">{text}</span>
    </span>
  );
}

export function TopBar({ onAbout }: { onAbout: () => void }) {
  const mode = useStore((s) => s.mode);
  const nav = (active: boolean) => `display text-[12px] tracking-[.16em] py-2 transition-colors ${active ? "text-fg" : "text-mute hover:text-fg"}`;
  return (
    <nav className="flex items-center gap-6" aria-label="Main">
      <a href="/" className="text-fg" aria-label="Opsonin home"><LogoMark size={38} /></a>
      <div className="mx-auto hidden items-center gap-10 md:flex">
        <button type="button" className={nav(mode === "live")} aria-pressed={mode === "live"} onClick={() => setMode("live")}>Live chain</button>
        <button type="button" className={nav(mode === "replay")} aria-pressed={mode === "replay"} onClick={() => setMode("replay")}>Replay</button>
        <button type="button" className={nav(mode === "sim")} aria-pressed={mode === "sim"} onClick={() => setMode("sim")}>Simulation</button>
        <button type="button" className={nav(false)} onClick={onAbout}>How it works</button>
        <a className={nav(false)} href={REPO_URL} target="_blank" rel="noreferrer">Source ↗</a>
      </div>
      <div className="ml-auto md:ml-0"><StatusPill /></div>
    </nav>
  );
}

export function MobileModeSwitch() {
  const mode = useStore((s) => s.mode);
  const b = (m: "live" | "sim" | "replay", label: string) => (
    <button type="button" className={`display min-h-[40px] flex-1 px-1.5 text-[10.5px] tracking-[.12em] ${mode === m ? "text-fg" : "text-mute"}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
      {label}{mode === m && <span className="mx-auto mt-1 block h-px w-8 bg-fg" />}
    </button>
  );
  return <div className="flex">{b("live", "Live")}{b("replay", "Replay")}{b("sim", "Sim")}</div>;
}

// ---------------------------------------------------------------- hero

export function Hero({ compact = false }: { compact?: boolean }) {
  return (
    <div className="pointer-events-none select-none text-center">
      <h1 className={`display font-bold leading-none ${compact ? "text-[38px]" : "text-[clamp(56px,7.4vw,112px)]"}`} style={{ letterSpacing: compact ? ".06em" : ".05em" }}>
        OPSONIN
      </h1>
      <p className={`label mt-3 ${compact ? "!text-[9px]" : ""}`} style={{ color: "var(--color-chrome)" }}>Fleet immune system · QoreChain</p>
    </div>
  );
}

export function Pitch() {
  return (
    <div className="max-w-[440px]">
      <p className="text-[17px] leading-snug text-fg">
        A stolen key can only <span className="text-ember">stop</span> robots.
        Only a <span className="text-ice">post-quantum key</span> can bring them back.
      </p>
      <p className="mt-2 text-[13.5px] leading-relaxed text-mute">
        A sentinel agent quarantines infected robots with rate-capped, restrict-only transactions. Release needs the owner's ML-DSA-87 signature, verified on chain.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- actions

export function Actions({ dense = false }: { dense?: boolean }) {
  const mode = useStore((s) => s.mode);
  const view = useStore((s) => s.view);
  const selected = useStore((s) => s.selected);
  const counts = useStore((s) => s.counts);
  const target = () => {
    const q = quarantinedNow();
    return selected !== null && q.includes(selected) ? [selected] : q;
  };
  const sz = dense ? "pill-sm" : "";
  return (
    <div className={`flex flex-wrap ${dense ? "gap-2" : "gap-3"}`}>
      <button type="button" className={`pill pill-solid ${sz}`} disabled={mode === "replay"} onClick={() => compromise(selected ?? undefined)}>
        Compromise {selected !== null ? robotLabel(selected) : "a robot"}
      </button>
      <button type="button" className={`pill pill-line pill-ice ${sz}`} disabled={mode === "replay" || !counts?.quarantined} onClick={() => release(target())}
        title={mode === "live" ? `Owner signs the release with ML-DSA-87; the contract verifies it with pqcVerify (${DEMO_KEY_NOTE})` : undefined}>
        Release · ML-DSA-87
      </button>
      <button type="button" className={`pill pill-line ${sz}`} disabled={mode !== "live" || !counts?.quarantined} onClick={() => attack(target().slice(0, 1))}
        title="The thief holds the owner's classical key, not the post-quantum key">
        Try stolen key
      </button>
      {mode === "sim" && (
        <button type="button" className={`pill pill-line ${sz}`} aria-pressed={view === "unprotected"} onClick={() => setView(view === "immune" ? "unprotected" : "immune")}>
          {view === "immune" ? "View unprotected ⇄" : "View immune ⇄"}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- cards

function Card({ title, right, children, className = "" }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`glass p-4 ${className}`} aria-label={title}>
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="label !text-fg">{title}</h2>
        {right}
      </header>
      {children}
    </section>
  );
}

function FleetCard() {
  const c = useStore((s) => s.counts);
  const h = useStore((s) => s.history);
  const mode = useStore((s) => s.mode);
  const n = useStore((s) => s.fleet?.n ?? 60);
  const ob = useStore((s) => s.outbreak);
  const view = useStore((s) => s.view);
  const pct = c ? Math.round(c.operational * 100) : 100;
  const R = 30, L = 2 * Math.PI * R;
  const W = 300, H = 44;
  const path = (xs: number[]) => xs.map((v, i) => `${i ? "L" : "M"}${((i / 179) * W).toFixed(1)},${(H - 2 - (v / n) * (H - 6)).toFixed(1)}`).join("");
  const row = (glyph: string, label: string, v: number | undefined, tone: string) => (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={`text-[13px] ${tone}`}><span aria-hidden className="mr-1.5">{glyph}</span>{label}</dt>
      <dd className="mono text-[13px]">{v ?? "–"}</dd>
    </div>
  );
  return (
    <Card title="Fleet" right={<span className="mono text-[11px] text-mute">{n} robots</span>}>
      <div className="flex items-center gap-4">
        <svg width="76" height="76" viewBox="0 0 76 76" role="img" aria-label={`Fleet operational ${pct} percent`}>
          <circle cx="38" cy="38" r={R} stroke="#24272b" strokeWidth="5" fill="none" />
          <circle cx="38" cy="38" r={R + 6} stroke="#3a3e44" strokeWidth="1" strokeDasharray="2 4" fill="none" />
          <circle cx="38" cy="38" r={R} stroke={pct >= 80 ? "#f3f4f6" : "#ff6a2b"} strokeWidth="5" fill="none" strokeLinecap="butt"
            strokeDasharray={`${(L * pct) / 100} ${L}`} transform="rotate(-90 38 38)" />
          <text x="38" y="43" textAnchor="middle" fontSize="15" fill="#f3f4f6" style={{ fontFamily: "var(--font-display)", fontWeight: 700 }}>{pct}%</text>
        </svg>
        <dl className="grid flex-1 gap-1">
          {row("●", "Healthy", c?.healthy, "text-fg")}
          {row("▲", "Infected", c?.infected, "text-ember")}
          {row("⬡", "Quarantined", c?.quarantined, "text-ice")}
          {row("✕", "Lost", c?.lost, "text-mute")}
        </dl>
      </div>
      <div className="hairline mt-4 flex items-baseline justify-between gap-3 pt-3" aria-live="polite">
        <span className="label">Time to containment</span>
        <span className="mono text-[13px]">{!ob ? "–" : mode === "sim" && view === "unprotected" ? <span className="text-ember">none · {c?.lost ?? 0} lost</span> : ob.contained ? <span className="text-ice">{ob.sec.toFixed(1)} s</span> : <span className="text-ember">{ob.sec.toFixed(0)} s · containing…</span>}</span>
      </div>
      <div className="mt-3">
        <div className="mb-1 flex justify-between">
          <span className="label">Infected over time</span>
          {mode === "sim" && <span className="text-[11px] text-mute"><span className="text-ember">━</span> unprotected · <span className="text-fg">━</span> immune</span>}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-11 w-full" preserveAspectRatio="none" role="img" aria-label="Infected robots over time">
          <line x1="0" y1={H - 2} x2={W} y2={H - 2} stroke="#2a2d31" />
          {mode === "sim" && <path d={path(h.unprotected)} fill="none" stroke="#ff6a2b" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />}
          <path d={path(h.immune)} fill="none" stroke="#f3f4f6" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
    </Card>
  );
}

function SentinelCard() {
  const mode = useStore((s) => s.mode);
  const w = useStore((s) => s.window);
  const b = useStore((s) => s.budget);
  if (mode === "sim") {
    return (
      <Card title="Sentinel">
        <p className="text-[13px] leading-relaxed text-mute">The same rules engine and authority cap run locally, with nothing sent to chain. Switch to <b className="text-fg">Live chain</b> to watch the real scoped EVM window.</p>
      </Card>
    );
  }
  const replay = mode === "replay";
  const qor = w ? (Number(w.remainingValue) / 1e6).toFixed(2) : "–";
  const mins = w ? Math.round((Number(w.remainingBlocks) * 1.03) / 60) : 0;
  const rem = b?.remaining ?? 20, cap = b?.cap ?? 20;
  return (
    <Card title="Sentinel leash" right={<span className="tag text-ice">{replay ? "scoped · recorded" : "scoped"}</span>}>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <div className="label">Authority</div>
          <div className="display mt-1 text-[22px] font-bold">{rem}<span className="text-mute">/{cap}</span></div>
          <div className="mt-1 flex gap-[3px]" aria-hidden>
            {/* biome-ignore lint/suspicious/noArrayIndexKey: fixed-length meter, position is the identity */}
            {Array.from({ length: cap }, (_, i) => <span key={i} className={`h-1.5 flex-1 ${i < rem ? "bg-fg" : "bg-rule"}`} />)}
          </div>
          <div className="mt-1.5 text-[11.5px] text-mute">quarantines per ~60 s</div>
        </div>
        <div>
          <div className="label">EVM window</div>
          <div className="display mt-1 text-[22px] font-bold">{w ? w.remainingTxs : "…"}<span className="text-[12px] text-mute"> txs</span></div>
          <div className="mt-1 text-[11.5px] leading-snug text-mute">{w ? <>{qor} QOR · ~{mins} min<br />target {short(w.allowedTargets[0] ?? REGISTRY, 4)} only</> : "reading…"}</div>
        </div>
      </div>
      <p className="hairline mt-3 pt-2.5 text-[11.5px] leading-snug text-mute">
        <span className="label mr-1.5">Spending rule</span>agent keys acting for the sentinel may only call <span className="mono text-fg">quarantine()</span>, outflow ≤ 1 uqor/day (<a className="text-ice underline decoration-ice/40 underline-offset-2" href={SPENDING_RULE_TX_URL} target="_blank" rel="noreferrer">set on chain</a>)
      </p>
      {b && b.overCap.length > 0 && (
        <div className="hairline mt-3 pt-3">
          <p className="text-[12.5px] text-ember">▲ Cap reached: {b.overCap.length} robot(s) wait for the owner.</p>
          {!replay && <button type="button" className="pill pill-ember pill-sm mt-2" onClick={() => escalate(b.overCap)}>Owner escalation</button>}
        </div>
      )}
    </Card>
  );
}

function InspectorCard() {
  const sel = useStore((s) => s.selected);
  const incidents = useStore((s) => s.incidents);
  const txs = useStore((s) => s.txs);
  const set = useStore((s) => s.set);
  const mode = useStore((s) => s.mode);
  if (sel === null) return null;
  const s = frame.state[sel] ?? 0;
  const inc = incidents.find((i) => i.robot === sel);
  const tx = txs.find((t) => t.robots.includes(sel) && t.tx);
  return (
    <Card title="Unit" right={<button type="button" className="label hover:!text-fg" onClick={() => set({ selected: null })} aria-label="Close inspector">close ✕</button>}>
      <div className="display text-[30px] font-bold leading-none">{robotLabel(sel)}</div>
      <div className={`mt-2 text-[13.5px] ${stateTone[s]}`}>{STATE_GLYPH[s]} {STATE_TEXT[s]}</div>
      {inc && <div className="mt-2 text-[12.5px] text-mute">Rule hits <span className="mono text-fg">{Object.entries(inc.hits).map(([k, v]) => `${k}×${v}`).join(" ")}</span> · risk {inc.score}</div>}
      {tx?.tx && <a className="mono mt-2 block text-[12px] text-ice underline decoration-ice/40 underline-offset-2" href={txUrl(tx.tx)} target="_blank" rel="noreferrer">{tx.kind} {short(tx.tx)}</a>}
      {s === ST.Quarantined && <button type="button" className="pill pill-line pill-ice pill-sm mt-3" disabled={mode === "replay"} title={DEMO_KEY_NOTE} onClick={() => release([sel])}>Release {robotLabel(sel)}</button>}
    </Card>
  );
}

function IncidentsCard() {
  const incidents = useStore((s) => s.incidents);
  return (
    <Card title="Incident reports" right={<span className="mono text-[11px] text-mute">{incidents.length}</span>}>
      {incidents.length === 0 ? <p className="text-[13px] text-mute">No incidents. Compromise a robot to start an outbreak.</p> : (
        <ul className="space-y-2.5">
          {incidents.slice(0, 5).map((i) => (
            <li key={`${i.robot}-${i.score}-${i.text}`} className="line-clamp-2 text-[12.5px] leading-snug text-chrome">
              <span className="display mr-1.5 text-[11px] font-bold text-ice">{i.label}</span>
              {i.text.replace(/^R-\d+ isolated: /, "")}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const statusTone: Record<TxEntry["status"], string> = { pending: "text-smolder", confirmed: "text-ice", failed: "text-ember", refused: "text-ember", local: "text-mute" };

function LedgerCard() {
  const txs = useStore((s) => s.txs);
  const mode = useStore((s) => s.mode);
  const anyLink = txs.some((t) => t.tx);
  return (
    <Card title="Ledger" right={<span className="label">{mode === "sim" ? "local only" : mode === "replay" ? "testnet · recorded" : "testnet"}</span>}>
      {txs.length === 0 ? <p className="text-[13px] text-mute">Quarantine and release transactions land here with explorer links (switch the explorer to Testnet).</p> : (
        <ul className="space-y-3">
          {txs.slice(0, 8).map((t) => (
            <li key={t.key} className="text-[12.5px]">
              <div className="flex items-center gap-2">
                <span className={`tag ${statusTone[t.status]}`}>{t.status}</span>
                <span className="display text-[10.5px] font-semibold tracking-[.12em]">{t.kind}</span>
                <span className="mono truncate text-[11px] text-mute">{t.robots.slice(0, 3).map(robotLabel).join(" ")}{t.robots.length > 3 ? ` +${t.robots.length - 3}` : ""}</span>
              </div>
              {t.tx && <a className="mono mt-1 block text-[11.5px] text-ice underline decoration-ice/40 underline-offset-2" href={txUrl(t.tx)} target="_blank" rel="noreferrer">{short(t.tx, 10)}</a>}
              {t.note && <div className="mt-0.5 text-[11.5px] text-mute">{t.note}</div>}
            </li>
          ))}
        </ul>
      )}
      {anyLink && (
        <p className="hairline mt-3 pt-2.5 text-[11px] leading-snug text-mute">
          The explorer labels these EVM-lane txs &ldquo;not quantum-safe&rdquo;: it only sees the classical tx signature. The owner&rsquo;s ML-DSA-87 signature travels in the calldata and is checked by the contract through the <span className="mono">pqcVerify</span> precompile, and the sender&rsquo;s EVM window was opened with a hybrid PQ signature.
        </p>
      )}
    </Card>
  );
}

export function CardStack() {
  return (
    <div className="space-y-3">
      <InspectorCard />
      <FleetCard />
      <SentinelCard />
      <IncidentsCard />
      <LedgerCard />
    </div>
  );
}

// ---------------------------------------------------------------- about

export function About({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="How it works"
      onClick={onClose} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: stops backdrop clicks inside the panel; keyboard close is on the dialog */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: same as above */}
      <div className="glass max-h-[86vh] w-full max-w-[620px] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="display text-[18px] font-bold tracking-[.14em]">How it works</h2>
          <button type="button" className="label hover:!text-fg" onClick={onClose}>close ✕</button>
        </div>
        <ol className="space-y-4 text-[14px] leading-relaxed text-chrome">
          <li><span className="display mr-2 text-[11px] text-mute">01</span>A rules engine (R1–R7) scores fleet telemetry. Over the threshold, the sentinel sends a <b className="text-fg">restrict-only</b> <span className="mono">quarantine</span> tx to <span className="mono">FleetRegistry</span>, from a scoped EVM window that can only call that contract, capped at 20 robots per 60 blocks.</li>
          <li><span className="display mr-2 text-[11px] text-mute">02</span>In the design, robot gateways cache the on-chain quarantine set and refuse motion commands carried in PQ-signed envelopes (<span className="mono">@opsonin/envelope</span>; the demo robots are simulated). <b className="text-fg">Stop is always honoured.</b></li>
          <li><span className="display mr-2 text-[11px] text-mute">03</span><b className="text-ice">Release</b> needs the owner's ML-DSA-87 signature, checked on chain by the <span className="mono">pqcVerify</span> precompile. A stolen classical key is refused.</li>
        </ol>
        <p className="hairline mt-5 pt-4 text-[12.5px] text-mute">Robots and the worm are simulated (a probabilistic model, no exploit code). Testnet only. Contract <a className="mono text-ice underline" href={addressUrl(REGISTRY)} target="_blank" rel="noreferrer">{short(REGISTRY, 4)}</a> · <a className="text-ice underline" href={REPO_URL} target="_blank" rel="noreferrer">source</a>.</p>
      </div>
    </div>
  );
}

export function Toast() {
  const t = useStore((s) => s.toast);
  if (!t) return null;
  return <div role="status" className="glass pointer-events-none fixed left-1/2 top-20 z-50 max-w-[92vw] -translate-x-1/2 px-4 py-2.5 text-[13px]">{t}</div>;
}
