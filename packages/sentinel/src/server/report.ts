/**
 * Incident reports. The decision is already made by the rules engine; this only explains it.
 * Template text (no LLM). The report's hash is the reasonHash anchored on chain with the quarantine.
 */
import { keccak256, stringToBytes } from "viem";
import { RULE_TEXT, type Proposal, type Rule } from "../rules.ts";

export type Incident = { robot: number; label: string; score: number; hits: Partial<Record<Rule, number>>; text: string };

export const robotLabel = (i: number) => `R-${String(i).padStart(3, "0")}`;

export function writeIncident(p: Proposal): Incident {
  const hits = Object.entries(p.hits).sort((a, b) => b[1]! - a[1]!) as Array<[Rule, number]>;
  const top = hits.slice(0, 2).map(([r, n]) => `${r} ${RULE_TEXT[r]}${n > 1 ? ` (x${n})` : ""}`).join("; ");
  const text = `${robotLabel(p.robot)} isolated: ${top}. Risk score ${p.score.toFixed(1)} crossed the quarantine threshold; this robot now refuses motion commands, stop still honoured.`;
  return { robot: p.robot, label: robotLabel(p.robot), score: Number(p.score.toFixed(2)), hits: p.hits, text };
}

/** Deterministic hash of the batch's incident reports (canonical: sorted by robot). */
export function reasonHashOf(incidents: Incident[]): `0x${string}` {
  const body = [...incidents].sort((a, b) => a.robot - b.robot).map((i) => `${i.label}|${i.text}`).join("\n");
  return keccak256(stringToBytes(body));
}
