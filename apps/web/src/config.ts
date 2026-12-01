/** Public, non-secret endpoints. Overridable at build time. No keys ever live in the browser bundle. */
export const SENTINEL_WS = import.meta.env.VITE_SENTINEL_WS ?? "wss://sentinel-production-bc015740.up.railway.app";
export const RELEASE_URL_DEFAULT = import.meta.env.VITE_RELEASE_URL ?? "https://release-production-b3c0fdb0.up.railway.app";
export const EXPLORER = "https://explore.qore.network";
export const REGISTRY = "0x5a69a9e6e5577ee42dd74d9f8a00714319d11f78";
export const REPO_URL = "https://github.com/valeriusxix/Opsonin";

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const short = (h: string, n = 6) => (h.length > 2 * n + 2 ? `${h.slice(0, n + 2)}…${h.slice(-n)}` : h);
export const robotLabel = (i: number) => `R-${String(i).padStart(3, "0")}`;

/** State codes shared with @opsonin/sim. */
export const ST = { Healthy: 0, Incubating: 1, Active: 2, Pending: 3, Quarantined: 4, Lost: 5 } as const;
export const STATE_TEXT = ["Healthy", "Infected (dormant)", "Infected (spreading)", "Quarantine pending", "Quarantined", "Lost"] as const;
/** Non-colour cue for every state (shape glyph), so state is never colour-only. */
export const STATE_GLYPH = ["●", "◐", "▲", "◌", "⬡", "✕"] as const;
