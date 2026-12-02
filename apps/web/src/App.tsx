import { lazy, Suspense, useEffect, useState } from "react";
import { useStore } from "./store.ts";
import { boot } from "./data.ts";
import { TopBar, MobileModeSwitch, StatusPill, Hero, Pitch, Actions, CardStack, About, Toast } from "./hud/Hud.tsx";
import { LogoMark } from "./hud/Logo.tsx";

const Scene = lazy(() => import("./scene/Scene.tsx"));

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function useIsMobile() {
  const q = "(max-width: 767px)";
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return m;
}

function Fallback() {
  return (
    <div className="absolute inset-0 grid place-items-center p-8 text-center text-mute">
      <div>
        <LogoMark size={96} className="mx-auto mb-5 text-chrome" />
        <p className="max-w-sm">3D view unavailable on this device (no WebGL). Fleet state, incidents and transactions still update in the panel.</p>
      </div>
    </div>
  );
}

function Skeleton() {
  return <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_42%_52%,#1a1b1e,#000_62%)]" aria-hidden />;
}

function MobileSheet() {
  const sheet = useStore((s) => s.sheet);
  const set = useStore((s) => s.set);
  const counts = useStore((s) => s.counts);
  const h = sheet === "peek" ? "36vh" : sheet === "half" ? "60vh" : "88vh";
  const next = sheet === "peek" ? "half" : sheet === "half" ? "full" : "peek";
  return (
    <section className="glass fixed inset-x-2 bottom-2 z-20 flex flex-col !rounded-[18px] transition-[height] duration-200"
      style={{ height: h, marginBottom: "env(safe-area-inset-bottom)" }} aria-label="Fleet control panel">
      <button type="button" className="flex min-h-[44px] w-full flex-col items-center justify-center" onClick={() => set({ sheet: next })} aria-label={`Panel ${sheet}; tap to show ${next}`}>
        <span className="h-1 w-10 rounded-full bg-rule" />
        <span className="mono mt-1.5 text-[11px] text-mute">
          <span className="text-fg">● {counts?.healthy ?? "–"}</span> · <span className="text-ember">▲ {counts?.infected ?? "–"}</span> · <span className="text-ice">⬡ {counts?.quarantined ?? "–"}</span> · ✕ {counts?.lost ?? "–"}
        </span>
      </button>
      <div className="px-3 pb-3"><Actions dense /></div>
      <div className="scroll-thin flex-1 overflow-y-auto px-3 pb-3"><CardStack /></div>
    </section>
  );
}

export default function App() {
  const mobile = useIsMobile();
  const [gl] = useState(webglAvailable);
  const [about, setAbout] = useState(false);
  useEffect(() => { boot(); }, []);
  return (
    <main className="fixed inset-0 overflow-hidden bg-void" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="absolute inset-0">{gl ? <Suspense fallback={<Skeleton />}><Scene /></Suspense> : <Fallback />}</div>
      <div className="grid-overlay pointer-events-none absolute inset-0" aria-hidden />

      {mobile ? (
        <>
          <header className="absolute inset-x-0 top-0 z-10 px-4 pt-3" style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}>
            <div className="flex items-center justify-between gap-2"><LogoMark size={30} /><MobileModeSwitch /></div>
            <div className="mt-2 flex justify-center"><StatusPill /></div>
            <div className="mt-2"><Hero compact /></div>
          </header>
          <MobileSheet />
        </>
      ) : (
        <>
          <header className="absolute inset-x-0 top-0 z-10 px-10 pt-6">
            <TopBar onAbout={() => setAbout(true)} />
          </header>
          <div className="absolute left-0 right-[396px] top-[92px] z-[5]"><Hero /></div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] h-[300px] bg-gradient-to-t from-black via-black/75 to-transparent" aria-hidden />
          <div className="absolute bottom-8 left-10 z-10 max-w-[calc(100%-470px)] space-y-5">
            <Pitch />
            <Actions />
          </div>
          <aside className="scroll-thin absolute bottom-6 right-6 top-[88px] z-10 w-[360px] overflow-y-auto pr-1" aria-label="Fleet control panel">
            <CardStack />
          </aside>
        </>
      )}
      {about && <About onClose={() => setAbout(false)} />}
      <Toast />
    </main>
  );
}
