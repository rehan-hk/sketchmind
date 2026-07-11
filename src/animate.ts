import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { PositionedSpec } from "./schema";
import { toSkeleton, type Skeleton } from "./toExcalidraw";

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
  /**
   * pre-existing elements to seed the scene with, shown from step 0 onward.
   * Lets `runMorph` layer the staged reveal of added nodes/edges on top of an
   * already-tweened scene instead of starting from an empty one.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  base?: any[];
}

export async function runReveal(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  api: { updateScene: (scene: { elements: any[] }) => void },
  skeletons: Skeleton[],
  plan: RevealStep[],
  { stepMs = 150, onStep, base }: RevealOptions = {},
): Promise<void> {
  await fontsReady();
  // convert once; regenerateIds:false keeps our node ids and edge-<i> ids stable
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const full = convertToExcalidrawElements(skeletons as any, { regenerateIds: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shown: any[] = base ? [...base] : [];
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

/**
 * Drives a single numeric value from `from` to `to` over `ms` milliseconds via
 * requestAnimationFrame, calling `onFrame` with the eased value on every tick
 * (ease-out cubic). The final call always delivers exactly `to`, so callers
 * can test `value === to` to detect the last frame. Resolves after that call.
 */
function tween(from: number, to: number, ms: number, onFrame: (value: number) => void): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    const span = to - from;
    const step = (now: number) => {
      const raw = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - raw, 3);
      onFrame(from + span * eased);
      if (raw < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

interface MorphDiff {
  keptNodeIds: Set<string>;
  addedNodeIds: Set<string>;
  removedNodeIds: Set<string>;
  /** `edge-<i>` ids (indices into `next.edges`) whose endpoints are both kept */
  keptEdgeIds: Set<string>;
  /** `edge-<i>` ids with at least one endpoint that isn't kept (i.e. new) */
  addedEdgeIds: Set<string>;
}

/**
 * Classifies nodes/edges between two turns of the same sketch. Edge identity
 * is positional (`edge-<i>`) and not stable across specs, so edges are never
 * diffed by id — only by whether their endpoints survived: an edge "stays" if
 * both ends are kept nodes, otherwise it's treated as new.
 */
function diffSpecs(prev: PositionedSpec, next: PositionedSpec): MorphDiff {
  const prevIds = new Set(prev.nodes.map((n) => n.id));
  const nextIds = new Set(next.nodes.map((n) => n.id));
  const keptNodeIds = new Set([...nextIds].filter((id) => prevIds.has(id)));
  const addedNodeIds = new Set([...nextIds].filter((id) => !prevIds.has(id)));
  const removedNodeIds = new Set([...prevIds].filter((id) => !nextIds.has(id)));

  const keptEdgeIds = new Set<string>();
  const addedEdgeIds = new Set<string>();
  next.edges.forEach((e, i) => {
    const id = `edge-${i}`;
    if (keptNodeIds.has(e.from) && keptNodeIds.has(e.to)) keptEdgeIds.add(id);
    else addedEdgeIds.add(id);
  });

  return { keptNodeIds, addedNodeIds, removedNodeIds, keptEdgeIds, addedEdgeIds };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function labelsByContainer(els: any[]): Map<string, any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const m = new Map<string, any>();
  for (const el of els) if (el.containerId) m.set(el.containerId, el);
  return m;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export interface MorphOptions {
  /** duration of the node-position tween */
  tweenMs?: number;
  /** how much of `tweenMs`, from the start, removed nodes spend fading out */
  fadeMs?: number;
  /** stepMs used for the staged reveal of added nodes/edges after the tween */
  addedStepMs?: number;
}

/**
 * Morphs the canvas from `prevPositioned` to `nextPositioned` instead of
 * replaying a full reveal: kept nodes glide to their new position, removed
 * nodes fade out, and added nodes/edges are staged in afterwards with the
 * existing reveal logic.
 *
 * Edges are never interpolated (their routed points would just point at
 * moving boxes) — they're omitted for the whole tween and the kept-and-final
 * routed edges are drawn only on the tween's last frame, then added edges
 * stage in with their nodes. If the current scene doesn't actually contain a
 * node this diff thinks is kept (a mismatch shouldn't happen, but the scene
 * is the source of truth), morphing isn't meaningful — fall back to a full
 * `runReveal` of `nextPositioned`.
 */
export async function runMorph(
  api: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    updateScene: (scene: { elements: any[] }) => void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    getSceneElements: () => readonly any[];
  },
  prevPositioned: PositionedSpec,
  nextPositioned: PositionedSpec,
  { tweenMs = 400, fadeMs = 200, addedStepMs = 90 }: MorphOptions = {},
): Promise<void> {
  await fontsReady();
  const nextSkeleton = toSkeleton(nextPositioned);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const nextFull = convertToExcalidrawElements(nextSkeleton as any, { regenerateIds: false });

  const reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) {
    api.updateScene({ elements: [...nextFull] });
    return;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const current: any[] = [...api.getSceneElements()];
  const currentById = new Map(current.map((el) => [el.id, el]));
  const nextById = new Map(nextFull.map((el) => [el.id, el]));
  const currentLabelByContainer = labelsByContainer(current);

  const diff = diffSpecs(prevPositioned, nextPositioned);

  // Fallback: the diff thinks nodes carried over but the live scene disagrees
  // (or nothing carried over at all) — a tween has nothing real to glide
  // from, so replay a full reveal of the next diagram instead.
  const destabilized =
    diff.keptNodeIds.size === 0 || [...diff.keptNodeIds].some((id) => !currentById.has(id));
  if (destabilized) {
    api.updateScene({ elements: [] });
    await runReveal(api, nextSkeleton, buildRevealPlan(nextPositioned), { stepMs: 150 });
    return;
  }

  const keptRecords = [...diff.keptNodeIds].map((id) => {
    // both already confirmed to exist: `id` came from currentById (destabilized
    // check above) and is a next-spec node id, so nextFull has a container for it
    const fromEl = currentById.get(id)!;
    const toEl = nextById.get(id)!;
    return {
      fromX: fromEl.x,
      fromY: fromEl.y,
      dx: toEl.x - fromEl.x,
      dy: toEl.y - fromEl.y,
      containerEl: fromEl,
      labelEl: currentLabelByContainer.get(id),
    };
  });

  const removedRecords = [...diff.removedNodeIds]
    .map((id) => ({ containerEl: currentById.get(id), labelEl: currentLabelByContainer.get(id) }))
    .filter((r) => r.containerEl);

  const finalKeptEls = nextFull.filter((el) => {
    const containerId = (el as { containerId?: string }).containerId;
    return diff.keptNodeIds.has(el.id) || (containerId !== undefined && diff.keptNodeIds.has(containerId));
  });
  const finalEdgeEls = nextFull.filter((el) => {
    const containerId = (el as { containerId?: string }).containerId;
    return diff.keptEdgeIds.has(el.id) || (containerId !== undefined && diff.keptEdgeIds.has(containerId));
  });

  let lastFrameEls = current;
  const tweenStart = performance.now();
  await tween(0, 1, tweenMs, (progress) => {
    if (progress === 1) {
      lastFrameEls = [...finalKeptEls, ...finalEdgeEls];
    } else {
      // fade is driven by real elapsed time, not the eased position progress
      // (ease-out front-loads its change, which would fade removed nodes out
      // far faster than fadeMs if reused directly)
      const fadeFrac = clamp01(1 - (performance.now() - tweenStart) / fadeMs);
      const containers = keptRecords.map((r) => ({
        ...r.containerEl,
        x: r.fromX + r.dx * progress,
        y: r.fromY + r.dy * progress,
      }));
      const labels = keptRecords
        .filter((r) => r.labelEl)
        .map((r) => ({ ...r.labelEl, x: r.labelEl.x + r.dx * progress, y: r.labelEl.y + r.dy * progress }));
      const fading =
        fadeFrac > 0
          ? removedRecords.flatMap((r) => {
              const opacity = Math.round((r.containerEl.opacity ?? 100) * fadeFrac);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const els: any[] = [{ ...r.containerEl, opacity }];
              if (r.labelEl) els.push({ ...r.labelEl, opacity });
              return els;
            })
          : [];
      lastFrameEls = [...containers, ...labels, ...fading];
    }
    api.updateScene({ elements: lastFrameEls });
  });

  const addedPlan = buildRevealPlan(nextPositioned).filter((step) =>
    step.kind === "node" ? diff.addedNodeIds.has(step.id) : diff.addedEdgeIds.has(step.id),
  );
  if (addedPlan.length) {
    await runReveal(api, nextSkeleton, addedPlan, { stepMs: addedStepMs, base: lastFrameEls });
  }
}
