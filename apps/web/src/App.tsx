import { lazy, Suspense, useEffect, useState } from "react";
import { useStore } from "./store.ts";
import { boot } from "./data.ts";
import { Header, PanelBody, Actions, Toast } from "./hud/Hud.tsx";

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
        <div className="mx-auto mb-4 h-24 w-24 rounded-full border-4 border-membrane/60 shadow-[0_0_40px_#7ff5d255]" />
        <p>3D view unavailable on this device (no WebGL). The fleet state, incidents and transactions still update in the panel.</p>
      </div>
    </div>
  );
}

function Skeleton() {
  return <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle_at_50%_45%,#0f1820,#07090c_70%)]" aria-hidden />;
}

function MobileSheet() {
  const sheet = useStore((s) => s.sheet);
  const set = useStore((s) => s.set);
  const counts = useStore((s) => s.counts);
  const h = sheet === "peek" ? "34vh" : sheet === "half" ? "58vh" : "88vh";
  const next = sheet === "peek" ? "half" : sheet === "half" ? "full" : "peek";
  return (
    <section className="fixed inset-x-0 bottom-0 z-20 flex flex-col rounded-t-2xl border-t border-line bg-panel/95 backdrop-blur transition-[height] duration-200"
      style={{ height: h, paddingBottom: "env(safe-area-inset-bottom)" }} aria-label="Fleet control panel">
      <button className="flex min-h-[44px] w-full flex-col items-center justify-center" onClick={() => set({ sheet: next })} aria-label={`Panel ${sheet}; tap to show ${next}`}>
        <span className="h-1.5 w-10 rounded-full bg-line" />
        <span className="mono mt-1 text-[11px] text-mute">
          ● {counts?.healthy ?? "–"} · ▲ {counts?.infected ?? "–"} · ⬡ {counts?.quarantined ?? "–"} · ✕ {counts?.lost ?? "–"}
        </span>
      </button>
      <div className="px-4 pb-3"><Actions /></div>
      <div className="scroll-thin flex-1 overflow-y-auto px-4 pb-4"><PanelBody withActions={false} /></div>
    </section>
  );
}

export default function App() {
  const mobile = useIsMobile();
  const [gl] = useState(webglAvailable);
  useEffect(() => { boot(); }, []);
  return (
    <main className="fixed inset-0 overflow-hidden" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="absolute inset-0">{gl ? <Suspense fallback={<Skeleton />}><Scene /></Suspense> : <Fallback />}</div>
      <header className="pointer-events-auto absolute inset-x-0 top-0 z-10 p-3 md:right-[400px]" style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}>
        <div className="card px-3 py-2"><Header /></div>
      </header>
      {mobile ? <MobileSheet /> : (
        <aside className="scroll-thin absolute bottom-3 right-3 top-3 z-10 w-[380px] overflow-y-auto rounded-2xl border border-line bg-panel/90 p-4 backdrop-blur" aria-label="Fleet control panel">
          <PanelBody />
        </aside>
      )}
      <Toast />
    </main>
  );
}
