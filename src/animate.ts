import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { PositionedSpec } from "./schema";
import type { Skeleton } from "./toExcalidraw";

export type RevealStep = { kind: "node" | "edge"; id: string };

export function buildRevealPlan(pos: PositionedSpec): RevealStep[] {
  const revealed = new Set<string>();
  const steps: RevealStep[] = [];
  const remainingEdges = pos.edges.map((e, i) => ({ ...e, id: `edge-${i}` }));

  const flushReadyEdges = () => {
    for (let i = remainingEdges.length - 1; i >= 0; i--) {
      const e = remainingEdges[i];
      if (revealed.has(e.from) && revealed.has(e.to)) {
        steps.push({ kind: "edge", id: e.id });
        remainingEdges.splice(i, 1);
      }
    }
  };

  for (const n of pos.nodes) {
    revealed.add(n.id);
    steps.push({ kind: "node", id: n.id });
    flushReadyEdges();
  }
  // any leftover edges (shouldn't happen after repair) revealed last
  for (const e of remainingEdges) steps.push({ kind: "edge", id: e.id });
  return steps;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * convertToExcalidrawElements measures label text with whatever font is
 * loaded at call time; if Excalifont isn't in yet, boxes get mis-measured and
 * labels render cropped. Nudge the font in and wait (bounded) before converting.
 */
async function fontsReady(): Promise<void> {
  try {
    document.fonts.load('20px "Excalifont"').catch(() => {});
    await Promise.race([document.fonts.ready, sleep(1500)]);
  } catch {
    // font API unavailable — draw with fallback metrics
  }
}

export interface RevealOptions {
  stepMs?: number;
  /** called after each step lands on the canvas — drives the chat plot log */
  onStep?: (done: number, total: number, step: RevealStep) => void;
}

export async function runReveal(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  api: { updateScene: (scene: { elements: any[] }) => void },
  skeletons: Skeleton[],
  plan: RevealStep[],
  { stepMs = 150, onStep }: RevealOptions = {},
): Promise<void> {
  await fontsReady();
  // convert once; regenerateIds:false keeps our node ids and edge-<i> ids stable
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const full = convertToExcalidrawElements(skeletons as any, { regenerateIds: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shown: any[] = [];
  let done = 0;
  for (const step of plan) {
    for (const el of full) {
      if (el.id === step.id || (el as { containerId?: string }).containerId === step.id) {
        if (!shown.includes(el)) shown.push(el);
      }
    }
    api.updateScene({ elements: [...shown] });
    done += 1;
    onStep?.(done, plan.length, step);
    await sleep(stepMs);
  }
}

/** Draw the full diagram at once (used when restoring a saved sketch). */
export async function drawInstant(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  api: { updateScene: (scene: { elements: any[] }) => void },
  skeletons: Skeleton[],
): Promise<void> {
  await fontsReady();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const full = convertToExcalidrawElements(skeletons as any, { regenerateIds: false });
  api.updateScene({ elements: [...full] });
}
