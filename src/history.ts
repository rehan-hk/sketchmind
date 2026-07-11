import type { DiagramKind, DiagramSpec } from "./schema";

// Sketch persistence: every conversation + its latest diagram spec lives in
// localStorage, same privacy posture as the BYOK key — nothing leaves the browser.

export interface PlotMeta {
  kind: DiagramKind;
  nodes: number;
  edges: number;
  ms: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** assistant messages only — drives the plot-log card */
  status?: "thinking" | "streaming" | "plotting" | "done" | "error";
  meta?: PlotMeta;
}

export interface Sketch {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  /** the latest successfully drawn diagram, for instant restore */
  spec: DiagramSpec | null;
}

const STORE = "sm_sketches";
const MAX_SKETCHES = 40;

export function newId(): string {
  return crypto.randomUUID();
}

export function sketchTitle(prompt: string): string {
  const t = prompt.trim().replace(/\s+/g, " ");
  return t.length > 46 ? `${t.slice(0, 46)}…` : t;
}

export function loadSketches(): Sketch[] {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Sketch[]) : [];
  } catch {
    return [];
  }
}

export function saveSketches(sketches: Sketch[]): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(sketches.slice(0, MAX_SKETCHES)));
  } catch {
    // storage full or unavailable — history is a convenience, never fatal
  }
}
