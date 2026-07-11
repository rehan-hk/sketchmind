# Sketchmind — AI Diagrammer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static, single-page web app where you type a description and watch a diagram draw itself live on an Excalidraw canvas, powered by Claude with the user's own API key.

**Architecture:** A one-way pipeline of small, isolated units: `prompt → claude.ts (structured graph) → layout.ts (dagre positions) → toExcalidraw.ts (element skeletons) → animate.ts (staged reveal on the canvas)`. Claude only ever emits a tiny semantic `{nodes, edges}` graph; our own deterministic code turns that into positioned Excalidraw shapes. The four pure units (schema, layout, toExcalidraw, buildRevealPlan) are TDD'd; the two boundaries that touch the network SDK and the canvas library are exercised by manual acceptance.

**Tech Stack:** Vite + React + TypeScript · `@excalidraw/excalidraw` · `@anthropic-ai/sdk` (+ `zod` + `@anthropic-ai/sdk/helpers/zod`) · `@dagrejs/dagre` · Vitest + `@testing-library/react`.

## Global Constraints

- **BYOK, client-only:** No backend, no database, no server. The Claude API key is user-supplied, stored only in `localStorage`, and sent only to Anthropic (`new Anthropic({ apiKey, dangerouslyAllowBrowser: true })`).
- **Default model:** `claude-opus-4-8` (exact ID, no date suffix). A settings dropdown also offers `claude-sonnet-5` and `claude-haiku-4-5`.
- **Structured output call is fixed:** `client.messages.parse({ ..., output_config: { format: zodOutputFormat(DiagramSchema) } })`; read `response.parsed_output` and guard `null`. Do NOT use the deprecated `output_format`. No streaming (output is a few KB).
- **TypeScript strict mode** on. **Vitest** for all automated tests. **Commit after every task.**
- **The library stays on the manual side:** `convertToExcalidrawElements` and `<Excalidraw>` are only touched in `animate.ts`'s impure `runReveal` and `App.tsx`. Pure units never import Excalidraw runtime. Tests mock `@excalidraw/excalidraw` and `@anthropic-ai/sdk`; never render real `<Excalidraw>` in Vitest (jsdom has no canvas/ResizeObserver).
- **This machine's node quirk:** a broken nvm hook breaks `node`/`npm` in non-interactive shells. Prefix every shell command with `command_not_found_handler() { return 127; }; unset -f _load_nvm 2>/dev/null` and use absolute binaries `/opt/homebrew/bin/npm` and `/opt/homebrew/bin/node`. Commands below assume this prefix.

---

### Task 1: Scaffold the project and render a blank Excalidraw canvas

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/vite-env.d.ts`
- Create (test setup): `vitest` config lives inside `vite.config.ts`

**Interfaces:**
- Produces: a running dev server showing a full-window Excalidraw canvas; a captured `excalidrawAPI` stored in a ref (type name confirmed in Step 3); a working `npm test` runner for later tasks.

- [ ] **Step 1: Scaffold Vite React-TS and install deps**

Run (from `/Users/rehan/Projects/sketchmind`, which already contains `docs/` and `.git`):

```bash
/opt/homebrew/bin/npm create vite@latest . -- --template react-ts
/opt/homebrew/bin/npm install
/opt/homebrew/bin/npm install @excalidraw/excalidraw @anthropic-ai/sdk zod @dagrejs/dagre
/opt/homebrew/bin/npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom @vitejs/plugin-react
```

If `npm create vite` refuses because the directory is non-empty, scaffold in a temp dir and copy `src/`, `index.html`, `vite.config.ts`, `tsconfig*.json`, `package.json` over — do NOT overwrite `docs/` or `.git/`.

- [ ] **Step 2: Configure Vite for Excalidraw + Vitest**

Excalidraw references `process.env` at runtime, which Vite does not define by default (the well-known "process is not defined" error). Define it and enable jsdom tests.

`vite.config.ts`:

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  define: {
    "process.env.IS_PREACT": JSON.stringify("false"),
  },
  test: {
    environment: "jsdom",
    setupFiles: [],
    globals: true,
  },
});
```

Add a test script to `package.json` `"scripts"`: `"test": "vitest run"`, `"test:watch": "vitest"`.

- [ ] **Step 3: Confirm the installed Excalidraw API names (do not trust recall)**

Run and record the exact exported imperative-API type name, the `updateScene` signature, and the CSS path:

```bash
/usr/bin/grep -rn "ImperativeAPI" node_modules/@excalidraw/excalidraw/dist/types 2>/dev/null | head
/usr/bin/grep -rn "updateScene" node_modules/@excalidraw/excalidraw/dist/types 2>/dev/null | head
ls node_modules/@excalidraw/excalidraw/dist/*.css node_modules/@excalidraw/excalidraw/*.css 2>/dev/null
/usr/bin/grep -rn "convertToExcalidrawElements" node_modules/@excalidraw/excalidraw/dist/types 2>/dev/null | head
```

Expected: the type is `ExcalidrawImperativeAPI` (use whatever the grep actually shows); CSS is `@excalidraw/excalidraw/index.css`. Use the confirmed names in Step 4 and in Tasks 6–7.

- [ ] **Step 4: Render a full-window canvas and capture the API**

`src/App.tsx`:

```tsx
import { useRef } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types/types";
import "@excalidraw/excalidraw/index.css";

export default function App() {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Excalidraw excalidrawAPI={(api) => (apiRef.current = api)} />
    </div>
  );
}
```

If Step 3 showed a different type name or import path, use that instead. `src/main.tsx` is the default Vite entry (renders `<App />`).

- [ ] **Step 5: Verify build + dev server (manual)**

Run:

```bash
/opt/homebrew/bin/npm run build
```

Expected: build succeeds with no type errors. Then `/opt/homebrew/bin/npm run dev` and open the URL — expected: a full-window Excalidraw canvas you can draw on. (No Vitest test in this task; the test runner is configured here and first exercised in Task 2.)

- [ ] **Step 6: Commit**

```bash
/opt/homebrew/bin/git add -A
/opt/homebrew/bin/git commit -m "chore: scaffold Vite+React+TS with Excalidraw canvas and Vitest"
```

---

### Task 2: `schema.ts` — diagram types, Zod schema, validate/repair

**Files:**
- Create: `src/schema.ts`
- Test: `src/__tests__/schema.test.ts`

**Interfaces:**
- Produces:
  - `type DiagramKind = "flowchart" | "architecture" | "er" | "mindmap" | "sequence"`
  - `type NodeShape = "rect" | "diamond" | "ellipse"`
  - `interface DiagramSpec { kind: DiagramKind; direction?: "TB" | "LR"; nodes: { id: string; label: string; group?: string; shape?: NodeShape }[]; edges: { from: string; to: string; label?: string }[] }`
  - `interface PositionedNode { id: string; label: string; shape: NodeShape; x: number; y: number; w: number; h: number }` (x/y are top-left, Excalidraw convention)
  - `interface PositionedSpec { kind: DiagramKind; direction: "TB" | "LR"; nodes: PositionedNode[]; edges: { from: string; to: string; label?: string }[] }`
  - `const DiagramSchema` (Zod object matching `DiagramSpec`)
  - `function validateAndRepairSpec(raw: DiagramSpec): DiagramSpec` — dedupes node ids, drops edges whose `from`/`to` is not an existing node id, drops self-referential noise-free (keep self-loops only if both ids exist).

- [ ] **Step 1: Write the failing test**

`src/__tests__/schema.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { validateAndRepairSpec, DiagramSchema } from "../schema";

describe("validateAndRepairSpec", () => {
  it("drops edges that reference a missing node", () => {
    const repaired = validateAndRepairSpec({
      kind: "flowchart",
      nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }],
      edges: [{ from: "a", to: "b" }, { from: "a", to: "ghost" }],
    });
    expect(repaired.edges).toEqual([{ from: "a", to: "b" }]);
  });

  it("dedupes duplicate node ids, keeping the first", () => {
    const repaired = validateAndRepairSpec({
      kind: "mindmap",
      nodes: [{ id: "a", label: "First" }, { id: "a", label: "Dupe" }],
      edges: [],
    });
    expect(repaired.nodes).toEqual([{ id: "a", label: "First" }]);
  });

  it("DiagramSchema rejects a node missing its label", () => {
    const bad = { kind: "flowchart", nodes: [{ id: "a" }], edges: [] };
    expect(DiagramSchema.safeParse(bad).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/opt/homebrew/bin/npm test -- schema`
Expected: FAIL — cannot import from `../schema` (module doesn't exist).

- [ ] **Step 3: Write `src/schema.ts`**

```ts
import { z } from "zod";

export type DiagramKind = "flowchart" | "architecture" | "er" | "mindmap" | "sequence";
export type NodeShape = "rect" | "diamond" | "ellipse";

export const DiagramSchema = z.object({
  kind: z.enum(["flowchart", "architecture", "er", "mindmap", "sequence"]),
  direction: z.enum(["TB", "LR"]).optional(),
  nodes: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        group: z.string().optional(),
        shape: z.enum(["rect", "diamond", "ellipse"]).optional(),
      }),
    )
    .min(1),
  edges: z.array(
    z.object({ from: z.string(), to: z.string(), label: z.string().optional() }),
  ),
});

export type DiagramSpec = z.infer<typeof DiagramSchema>;

export interface PositionedNode {
  id: string;
  label: string;
  shape: NodeShape;
  x: number; // top-left
  y: number; // top-left
  w: number;
  h: number;
}

export interface PositionedSpec {
  kind: DiagramKind;
  direction: "TB" | "LR";
  nodes: PositionedNode[];
  edges: { from: string; to: string; label?: string }[];
}

export function validateAndRepairSpec(raw: DiagramSpec): DiagramSpec {
  const seen = new Set<string>();
  const nodes = raw.nodes.filter((n) => {
    if (seen.has(n.id)) return false;
    seen.add(n.id);
    return true;
  });
  const ids = new Set(nodes.map((n) => n.id));
  const edges = raw.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  return { ...raw, nodes, edges };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `/opt/homebrew/bin/npm test -- schema`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
/opt/homebrew/bin/git add src/schema.ts src/__tests__/schema.test.ts
/opt/homebrew/bin/git commit -m "feat: diagram schema, types, and validate/repair"
```

---

### Task 3: `layout.ts` — dagre positioning (pure)

**Files:**
- Create: `src/layout.ts`
- Test: `src/__tests__/layout.test.ts`

**Interfaces:**
- Consumes: `DiagramSpec`, `PositionedSpec`, `NodeShape` from `../schema`.
- Produces: `function layout(spec: DiagramSpec): PositionedSpec` — assigns top-left `x,y` and size `w,h` to every node using dagre; default `direction` per kind (`LR` for architecture/mindmap, else `TB`); node width scales with label length, clamped `[120, 320]`, height `64`.

- [ ] **Step 1: Write the failing test**

`src/__tests__/layout.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { layout } from "../layout";
import type { DiagramSpec } from "../schema";

const chain: DiagramSpec = {
  kind: "flowchart",
  nodes: [
    { id: "a", label: "Start" },
    { id: "b", label: "Middle" },
    { id: "c", label: "End" },
  ],
  edges: [
    { from: "a", to: "b" },
    { from: "b", to: "c" },
  ],
};

describe("layout", () => {
  it("gives every node finite position and size", () => {
    const out = layout(chain);
    for (const n of out.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
      expect(n.w).toBeGreaterThanOrEqual(120);
      expect(n.h).toBe(64);
      expect(n.shape).toBe("rect");
    }
  });

  it("stacks a TB chain top-to-bottom (increasing y)", () => {
    const out = layout(chain);
    const y = (id: string) => out.nodes.find((n) => n.id === id)!.y;
    expect(y("a")).toBeLessThan(y("b"));
    expect(y("b")).toBeLessThan(y("c"));
  });

  it("defaults architecture to LR", () => {
    const out = layout({ ...chain, kind: "architecture" });
    expect(out.direction).toBe("LR");
  });

  it("preserves edges", () => {
    expect(layout(chain).edges).toEqual(chain.edges);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/opt/homebrew/bin/npm test -- layout`
Expected: FAIL — cannot import from `../layout`.

- [ ] **Step 3: Write `src/layout.ts`**

```ts
import dagre from "@dagrejs/dagre";
import type { DiagramSpec, PositionedSpec, PositionedNode, NodeShape } from "./schema";

const HEIGHT = 64;

function nodeWidth(label: string): number {
  return Math.min(320, Math.max(120, label.length * 9 + 40));
}

function defaultDirection(kind: DiagramSpec["kind"]): "TB" | "LR" {
  return kind === "architecture" || kind === "mindmap" ? "LR" : "TB";
}

export function layout(spec: DiagramSpec): PositionedSpec {
  const direction = spec.direction ?? defaultDirection(spec.kind);

  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: direction, nodesep: 60, ranksep: 90, marginx: 40, marginy: 40 });
  g.setDefaultEdgeLabel(() => ({}));

  for (const n of spec.nodes) {
    g.setNode(n.id, { width: nodeWidth(n.label), height: HEIGHT });
  }
  for (const e of spec.edges) {
    if (g.hasNode(e.from) && g.hasNode(e.to)) g.setEdge(e.from, e.to);
  }

  dagre.layout(g);

  const nodes: PositionedNode[] = spec.nodes.map((n) => {
    const d = g.node(n.id); // dagre gives CENTER x/y
    const w = nodeWidth(n.label);
    return {
      id: n.id,
      label: n.label,
      shape: (n.shape ?? "rect") as NodeShape,
      x: d.x - w / 2, // convert to top-left for Excalidraw
      y: d.y - HEIGHT / 2,
      w,
      h: HEIGHT,
    };
  });

  return { kind: spec.kind, direction, nodes, edges: spec.edges };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `/opt/homebrew/bin/npm test -- layout`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
/opt/homebrew/bin/git add src/layout.ts src/__tests__/layout.test.ts
/opt/homebrew/bin/git commit -m "feat: dagre-based diagram layout"
```

---

### Task 4: `toExcalidraw.ts` — positioned spec → element skeletons (pure)

**Files:**
- Create: `src/toExcalidraw.ts`
- Test: `src/__tests__/toExcalidraw.test.ts`

**Interfaces:**
- Consumes: `PositionedSpec` from `../schema`.
- Produces:
  - `type Skeleton` — our own minimal element-skeleton union (so pure code never imports Excalidraw runtime). Shape:
    ```ts
    type NodeSkeleton = { type: "rectangle" | "diamond" | "ellipse"; id: string; x: number; y: number; width: number; height: number; label: { text: string } };
    type EdgeSkeleton = { type: "arrow"; id: string; x: number; y: number; start: { id: string }; end: { id: string }; label?: { text: string } };
    type Skeleton = NodeSkeleton | EdgeSkeleton;
    ```
  - `function toSkeleton(pos: PositionedSpec): Skeleton[]` — one node skeleton per node (shape mapped: `rect→rectangle`), one arrow skeleton per edge with `id: "edge-<i>"`, `start: { id: from }`, `end: { id: to }`, and an optional `label`. `x/y` on arrows is a nominal start point (the real geometry comes from bindings at convert time); use the source node's position.

- [ ] **Step 1: Write the failing test**

`src/__tests__/toExcalidraw.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { toSkeleton } from "../toExcalidraw";
import type { PositionedSpec } from "../schema";

const pos: PositionedSpec = {
  kind: "flowchart",
  direction: "TB",
  nodes: [
    { id: "a", label: "Start", shape: "rect", x: 0, y: 0, w: 120, h: 64 },
    { id: "b", label: "Choose", shape: "diamond", x: 0, y: 200, w: 140, h: 64 },
  ],
  edges: [{ from: "a", to: "b", label: "go" }],
};

describe("toSkeleton", () => {
  it("emits one skeleton per node with mapped shape and label", () => {
    const s = toSkeleton(pos);
    const rect = s.find((e) => e.id === "a")!;
    expect(rect.type).toBe("rectangle");
    expect((rect as any).label.text).toBe("Start");
    expect(s.find((e) => e.id === "b")!.type).toBe("diamond");
  });

  it("emits one bound arrow per edge referencing existing node ids", () => {
    const s = toSkeleton(pos);
    const arrows = s.filter((e) => e.type === "arrow") as any[];
    expect(arrows).toHaveLength(1);
    expect(arrows[0].start.id).toBe("a");
    expect(arrows[0].end.id).toBe("b");
    expect(arrows[0].label.text).toBe("go");
    const nodeIds = new Set(pos.nodes.map((n) => n.id));
    for (const ar of arrows) {
      expect(nodeIds.has(ar.start.id)).toBe(true);
      expect(nodeIds.has(ar.end.id)).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/opt/homebrew/bin/npm test -- toExcalidraw`
Expected: FAIL — cannot import from `../toExcalidraw`.

- [ ] **Step 3: Write `src/toExcalidraw.ts`**

```ts
import type { PositionedSpec, NodeShape } from "./schema";

type ExcalidrawShape = "rectangle" | "diamond" | "ellipse";
export type NodeSkeleton = {
  type: ExcalidrawShape;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: { text: string };
};
export type EdgeSkeleton = {
  type: "arrow";
  id: string;
  x: number;
  y: number;
  start: { id: string };
  end: { id: string };
  label?: { text: string };
};
export type Skeleton = NodeSkeleton | EdgeSkeleton;

const SHAPE: Record<NodeShape, ExcalidrawShape> = {
  rect: "rectangle",
  diamond: "diamond",
  ellipse: "ellipse",
};

export function toSkeleton(pos: PositionedSpec): Skeleton[] {
  const nodeById = new Map(pos.nodes.map((n) => [n.id, n]));

  const nodes: Skeleton[] = pos.nodes.map((n) => ({
    type: SHAPE[n.shape],
    id: n.id,
    x: n.x,
    y: n.y,
    width: n.w,
    height: n.h,
    label: { text: n.label },
  }));

  const edges: Skeleton[] = pos.edges.map((e, i) => {
    const src = nodeById.get(e.from)!;
    const arrow: EdgeSkeleton = {
      type: "arrow",
      id: `edge-${i}`,
      x: src.x + src.w / 2,
      y: src.y + src.h,
      start: { id: e.from },
      end: { id: e.to },
    };
    if (e.label) arrow.label = { text: e.label };
    return arrow;
  });

  return [...nodes, ...edges];
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `/opt/homebrew/bin/npm test -- toExcalidraw`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
/opt/homebrew/bin/git add src/toExcalidraw.ts src/__tests__/toExcalidraw.test.ts
/opt/homebrew/bin/git commit -m "feat: map positioned graph to Excalidraw element skeletons"
```

---

### Task 5: `claude.ts` — call Claude, get a validated `DiagramSpec`

**Files:**
- Create: `src/claude.ts`
- Test: `src/__tests__/claude.test.ts`

**Interfaces:**
- Consumes: `DiagramSchema`, `DiagramSpec`, `validateAndRepairSpec` from `../schema`.
- Produces:
  - `class DiagramError extends Error { kind: "auth" | "rate" | "refusal" | "empty" | "parse" | "network" }`
  - `function mapError(err: unknown): DiagramError` — maps SDK error status codes (401→auth, 429/529→rate, otherwise→network) to a `DiagramError`. Pure; unit-tested.
  - `const SYSTEM_PROMPT: string` — the diagram-engine instructions (below).
  - `async function generateDiagram(prompt: string, apiKey: string, model?: string): Promise<DiagramSpec>` — throws `DiagramError("empty")` on blank prompt; calls `client.messages.parse` with `zodOutputFormat(DiagramSchema)`; throws `DiagramError("refusal")` if `parsed_output` is null; returns `validateAndRepairSpec(parsed_output)`.

- [ ] **Step 1: Write the failing test**

`src/__tests__/claude.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { mapError, DiagramError, SYSTEM_PROMPT } from "../claude";

describe("mapError", () => {
  it("maps 401 to auth", () => {
    expect(mapError({ status: 401 }).kind).toBe("auth");
  });
  it("maps 429 to rate", () => {
    expect(mapError({ status: 429 }).kind).toBe("rate");
  });
  it("maps unknown errors to network", () => {
    expect(mapError(new Error("boom")).kind).toBe("network");
  });
  it("always returns a DiagramError", () => {
    expect(mapError({ status: 401 })).toBeInstanceOf(DiagramError);
  });
});

describe("SYSTEM_PROMPT", () => {
  it("names all five diagram kinds so the model can choose", () => {
    for (const k of ["flowchart", "architecture", "er", "mindmap", "sequence"]) {
      expect(SYSTEM_PROMPT).toContain(k);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/opt/homebrew/bin/npm test -- claude`
Expected: FAIL — cannot import from `../claude`.

- [ ] **Step 3: Write `src/claude.ts`**

```ts
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { DiagramSchema, validateAndRepairSpec, type DiagramSpec } from "./schema";

export type DiagramErrorKind = "auth" | "rate" | "refusal" | "empty" | "parse" | "network";

export class DiagramError extends Error {
  kind: DiagramErrorKind;
  constructor(kind: DiagramErrorKind, message?: string) {
    super(message ?? kind);
    this.kind = kind;
    this.name = "DiagramError";
  }
}

export function mapError(err: unknown): DiagramError {
  const status = (err as { status?: number })?.status;
  if (status === 401 || status === 403) return new DiagramError("auth", "Invalid API key");
  if (status === 429 || status === 529) return new DiagramError("rate", "Claude is busy");
  const message = err instanceof Error ? err.message : String(err);
  return new DiagramError("network", message);
}

export const SYSTEM_PROMPT = `You are a diagramming engine. Convert the user's description into a DIAGRAM GRAPH of nodes and edges.

Rules:
- Choose "kind": flowchart (processes/decisions), architecture (systems/services/data stores), er (entities/relationships), mindmap (central idea + branches), sequence (ordered interactions between actors).
- "nodes": one per distinct component/step/entity/actor. "id" = short unique snake_case slug. "label" = human text, at most 6 words.
- "shape": use "diamond" for decision/branch nodes in flowcharts, "ellipse" for start/end nodes and mindmap leaves, otherwise "rect".
- "edges": connect nodes by id. Add a short "label" only when it clarifies the relationship (e.g. "yes"/"no" on a decision, "reads"/"writes", cardinality like "1..*").
- "direction": "TB" for flowcharts and sequences, "LR" for architecture and mindmaps, unless the description implies otherwise.
- Keep it focused: 4-15 nodes. Do not invent components the description does not imply.

Example — description: "signup flow: user submits form, validate; if invalid show error, else create account and email them"
Example — graph:
{"kind":"flowchart","direction":"TB","nodes":[{"id":"submit","label":"Submit form","shape":"rect"},{"id":"validate","label":"Valid?","shape":"diamond"},{"id":"error","label":"Show error","shape":"rect"},{"id":"create","label":"Create account","shape":"rect"},{"id":"email","label":"Send welcome email","shape":"rect"}],"edges":[{"from":"submit","to":"validate"},{"from":"validate","to":"error","label":"no"},{"from":"validate","to":"create","label":"yes"},{"from":"create","to":"email"}]}

Return only the graph.`;

export async function generateDiagram(
  prompt: string,
  apiKey: string,
  model: string = "claude-opus-4-8",
): Promise<DiagramSpec> {
  if (!prompt.trim()) throw new DiagramError("empty", "Describe something to draw");
  if (!apiKey.trim()) throw new DiagramError("auth", "Add your Claude API key");

  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  let response;
  try {
    response = await client.messages.parse({
      model,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: prompt.trim() }],
      output_config: { format: zodOutputFormat(DiagramSchema, "diagram") },
    });
  } catch (err) {
    throw mapError(err);
  }

  if (!response.parsed_output) {
    throw new DiagramError("refusal", "Claude couldn't turn that into a diagram");
  }
  return validateAndRepairSpec(response.parsed_output);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `/opt/homebrew/bin/npm test -- claude`
Expected: PASS (5 tests). (These cover the pure `mapError` + prompt; `generateDiagram`'s network path is verified in Step 5.)

- [ ] **Step 5: Real-call verification (manual, one time) — confirms the browser SDK path**

This is the build-time check the spec calls for. Create a throwaway `scripts/smoke-claude.mjs`:

```js
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
const S = z.object({ kind: z.string(), nodes: z.array(z.object({ id: z.string(), label: z.string() })), edges: z.array(z.object({ from: z.string(), to: z.string() })) });
const c = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const r = await c.messages.parse({ model: "claude-opus-4-8", max_tokens: 2000, messages: [{ role: "user", content: "chat app: react -> socket server -> redis, plus postgres" }], output_config: { format: zodOutputFormat(S, "d") } });
console.log(JSON.stringify(r.parsed_output, null, 2));
```

Run (user supplies their key; do NOT hardcode it):

```bash
ANTHROPIC_API_KEY=... /usr/bin/env -i HOME="$HOME" PATH="/opt/homebrew/bin:/usr/bin:/bin" ANTHROPIC_API_KEY="$ANTHROPIC_API_KEY" /opt/homebrew/bin/node scripts/smoke-claude.mjs
```

Expected: a JSON graph prints. This confirms `messages.parse` + `zodOutputFormat` returns `parsed_output`. Then delete `scripts/smoke-claude.mjs` (don't commit it). Note: this Node run confirms the *call shape*; the browser CORS path is confirmed for real during Task 7 manual acceptance.

- [ ] **Step 6: Commit**

```bash
/opt/homebrew/bin/git add src/claude.ts src/__tests__/claude.test.ts
/opt/homebrew/bin/git commit -m "feat: Claude call returning a validated diagram graph"
```

---

### Task 6: `animate.ts` — reveal ordering (pure) + staged canvas reveal (impure)

**Files:**
- Create: `src/animate.ts`
- Test: `src/__tests__/animate.test.ts`

**Interfaces:**
- Consumes: `PositionedSpec` from `../schema`; `Skeleton` from `../toExcalidraw`; the Excalidraw imperative API + `convertToExcalidrawElements` (impure part only).
- Produces:
  - `type RevealStep = { kind: "node" | "edge"; id: string }`
  - `function buildRevealPlan(pos: PositionedSpec): RevealStep[]` — pure. Reveals nodes in spec order; after each node, reveals any edge (`id: "edge-<i>"`) whose both endpoints are already revealed. Guarantees: every node appears exactly once; every edge appears after both its endpoints; edge ids match `toSkeleton`'s `edge-<i>`.
  - `async function runReveal(api, skeletons: Skeleton[], plan: RevealStep[], stepMs?: number): Promise<void>` — impure. Converts the full skeleton once via `convertToExcalidrawElements(skeletons, { regenerateIds: false })`, then reveals cumulatively: for each step, add the converted element whose `id` matches the step id **plus** any element whose `containerId` equals it (bound label text), and call `api.updateScene({ elements })`. Manual acceptance only.

- [ ] **Step 1: Write the failing test (pure part only)**

`src/__tests__/animate.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { buildRevealPlan } from "../animate";
import type { PositionedSpec } from "../schema";

const pos: PositionedSpec = {
  kind: "flowchart",
  direction: "TB",
  nodes: [
    { id: "a", label: "A", shape: "rect", x: 0, y: 0, w: 120, h: 64 },
    { id: "b", label: "B", shape: "rect", x: 0, y: 200, w: 120, h: 64 },
    { id: "c", label: "C", shape: "rect", x: 0, y: 400, w: 120, h: 64 },
  ],
  edges: [
    { from: "a", to: "b" }, // edge-0
    { from: "b", to: "c" }, // edge-1
  ],
};

describe("buildRevealPlan", () => {
  it("reveals every node once and every edge once", () => {
    const plan = buildRevealPlan(pos);
    expect(plan.filter((s) => s.kind === "node").map((s) => s.id).sort()).toEqual(["a", "b", "c"]);
    expect(plan.filter((s) => s.kind === "edge").map((s) => s.id).sort()).toEqual(["edge-0", "edge-1"]);
  });

  it("reveals each edge only after both endpoints", () => {
    const plan = buildRevealPlan(pos);
    const idx = (id: string) => plan.findIndex((s) => s.id === id);
    expect(idx("edge-0")).toBeGreaterThan(idx("a"));
    expect(idx("edge-0")).toBeGreaterThan(idx("b"));
    expect(idx("edge-1")).toBeGreaterThan(idx("b"));
    expect(idx("edge-1")).toBeGreaterThan(idx("c"));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `/opt/homebrew/bin/npm test -- animate`
Expected: FAIL — cannot import from `../animate`.

- [ ] **Step 3: Write `src/animate.ts`**

```ts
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

export async function runReveal(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  api: { updateScene: (scene: { elements: any[] }) => void },
  skeletons: Skeleton[],
  plan: RevealStep[],
  stepMs = 150,
): Promise<void> {
  // convert once; regenerateIds:false keeps our node ids and edge-<i> ids stable
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const full = convertToExcalidrawElements(skeletons as any, { regenerateIds: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const shown: any[] = [];
  for (const step of plan) {
    for (const el of full) {
      if (el.id === step.id || (el as { containerId?: string }).containerId === step.id) {
        if (!shown.includes(el)) shown.push(el);
      }
    }
    api.updateScene({ elements: [...shown] });
    await sleep(stepMs);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `/opt/homebrew/bin/npm test -- animate`
Expected: PASS (2 tests). (`runReveal` is not tested here — it touches the Excalidraw runtime and is covered by Task 7 manual acceptance.)

- [ ] **Step 5: Commit**

```bash
/opt/homebrew/bin/git add src/animate.ts src/__tests__/animate.test.ts
/opt/homebrew/bin/git commit -m "feat: reveal-plan ordering and staged canvas reveal"
```

---

### Task 7: `App.tsx` — settings, prompt bar, wiring, error UI

**Files:**
- Modify: `src/App.tsx` (replace Task 1's blank-canvas version)
- Create: `src/settings.ts` (localStorage helpers)
- Test: `src/__tests__/settings.test.ts`, `src/__tests__/app.test.tsx`

**Interfaces:**
- Consumes: `generateDiagram`, `DiagramError` from `./claude`; `layout` from `./layout`; `toSkeleton` from `./toExcalidraw`; `buildRevealPlan`, `runReveal` from `./animate`.
- Produces: `src/settings.ts` — `getKey()/setKey(k)/getModel()/setModel(m)` over `localStorage` (keys `sm_key`, `sm_model`; model default `claude-opus-4-8`). `App` wires the full pipeline and renders friendly errors.

- [ ] **Step 1: Write the failing test for settings**

`src/__tests__/settings.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { getKey, setKey, getModel, setModel } from "../settings";

beforeEach(() => localStorage.clear());

describe("settings", () => {
  it("round-trips the key", () => {
    setKey("sk-test");
    expect(getKey()).toBe("sk-test");
  });
  it("defaults the model to claude-opus-4-8", () => {
    expect(getModel()).toBe("claude-opus-4-8");
  });
  it("round-trips a chosen model", () => {
    setModel("claude-haiku-4-5");
    expect(getModel()).toBe("claude-haiku-4-5");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `/opt/homebrew/bin/npm test -- settings`
Expected: FAIL — cannot import from `../settings`.

- [ ] **Step 3: Write `src/settings.ts`**

```ts
const KEY = "sm_key";
const MODEL = "sm_model";
const DEFAULT_MODEL = "claude-opus-4-8";

export function getKey(): string {
  return localStorage.getItem(KEY) ?? "";
}
export function setKey(k: string): void {
  localStorage.setItem(KEY, k);
}
export function getModel(): string {
  return localStorage.getItem(MODEL) ?? DEFAULT_MODEL;
}
export function setModel(m: string): void {
  localStorage.setItem(MODEL, m);
}
```

- [ ] **Step 4: Run to verify settings passes**

Run: `/opt/homebrew/bin/npm test -- settings`
Expected: PASS (3 tests).

- [ ] **Step 5: Write the App integration test (mock BOTH the SDK and Excalidraw)**

`src/__tests__/app.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// Never render real Excalidraw in jsdom: stub the module.
const updateScene = vi.fn();
vi.mock("@excalidraw/excalidraw", () => ({
  Excalidraw: (props: { excalidrawAPI?: (api: unknown) => void }) => {
    props.excalidrawAPI?.({ updateScene });
    return null;
  },
  convertToExcalidrawElements: (sk: { id: string }[]) => sk.map((s) => ({ ...s })),
}));

// Mock the Claude call so no network happens.
vi.mock("../claude", async (orig) => {
  const actual = await (orig() as Promise<Record<string, unknown>>);
  return {
    ...actual,
    generateDiagram: vi.fn(async () => ({
      kind: "flowchart",
      nodes: [{ id: "a", label: "A" }, { id: "b", label: "B" }],
      edges: [{ from: "a", to: "b" }],
    })),
  };
});

import App from "../App";

beforeEach(() => {
  localStorage.clear();
  updateScene.mockClear();
});

describe("App", () => {
  it("draws a diagram after submitting a prompt with a key set", async () => {
    localStorage.setItem("sm_key", "sk-test");
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText(/describe/i), {
      target: { value: "a to b" },
    });
    fireEvent.click(screen.getByRole("button", { name: /draw/i }));
    await waitFor(() => expect(updateScene).toHaveBeenCalled());
  });
});
```

- [ ] **Step 6: Run to verify it fails**

Run: `/opt/homebrew/bin/npm test -- app`
Expected: FAIL — `App` doesn't yet render a prompt input / Draw button / run the pipeline.

- [ ] **Step 7: Write `src/App.tsx`**

```tsx
import { useRef, useState } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types/types";
import "@excalidraw/excalidraw/index.css";
import { generateDiagram, DiagramError } from "./claude";
import { layout } from "./layout";
import { toSkeleton } from "./toExcalidraw";
import { buildRevealPlan, runReveal } from "./animate";
import { getKey, setKey, getModel, setModel } from "./settings";

const MODELS = ["claude-opus-4-8", "claude-sonnet-5", "claude-haiku-4-5"];

const ERROR_TEXT: Record<string, string> = {
  auth: "Check your Claude API key (open Settings).",
  rate: "Claude is busy — try again in a moment.",
  refusal: "Couldn't draw that — try rephrasing.",
  empty: "Type a description first.",
  parse: "Claude's response wasn't a valid diagram — try again.",
  network: "Couldn't reach Anthropic — check your network and key.",
};

export default function App() {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const [prompt, setPrompt] = useState("");
  const [key, setKeyState] = useState(getKey());
  const [model, setModelState] = useState(getModel());
  const [showSettings, setShowSettings] = useState(!getKey());
  const [status, setStatus] = useState<"idle" | "drawing" | "error">("idle");
  const [error, setError] = useState("");

  async function onDraw() {
    setError("");
    setStatus("drawing");
    try {
      const spec = await generateDiagram(prompt, key, model);
      const positioned = layout(spec);
      const skeleton = toSkeleton(positioned);
      const plan = buildRevealPlan(positioned);
      apiRef.current?.updateScene({ elements: [] });
      if (apiRef.current) await runReveal(apiRef.current, skeleton, plan);
      setStatus("idle");
    } catch (err) {
      const kind = err instanceof DiagramError ? err.kind : "network";
      setError(ERROR_TEXT[kind] ?? ERROR_TEXT.network);
      setStatus("error");
      if (kind === "auth") setShowSettings(true);
    }
  }

  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", gap: 8, padding: 8, alignItems: "center", background: "#111827" }}>
        <input
          style={{ flex: 1, padding: "8px 10px" }}
          placeholder="Describe a diagram… (e.g. 'chat app: react → socket server → redis, + postgres')"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onDraw()}
        />
        <button onClick={onDraw} disabled={status === "drawing" || !prompt.trim()}>
          {status === "drawing" ? "Drawing…" : "Draw"}
        </button>
        <button onClick={() => setShowSettings((s) => !s)}>Settings</button>
      </div>

      {error && <div style={{ padding: 8, color: "#fca5a5", background: "#1f2937" }}>{error}</div>}

      {showSettings && (
        <div style={{ padding: 12, background: "#0b0f19", color: "#e5e7eb", display: "grid", gap: 8 }}>
          <label>
            Claude API key (stored only in this browser):{" "}
            <input
              type="password"
              value={key}
              onChange={(e) => {
                setKeyState(e.target.value);
                setKey(e.target.value);
              }}
              style={{ width: 320 }}
            />
          </label>
          <label>
            Model:{" "}
            <select
              value={model}
              onChange={(e) => {
                setModelState(e.target.value);
                setModel(e.target.value);
              }}
            >
              {MODELS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div style={{ flex: 1, position: "relative" }}>
        <Excalidraw excalidrawAPI={(api) => (apiRef.current = api)} />
      </div>
    </div>
  );
}
```

- [ ] **Step 8: Run to verify app + full suite passes**

Run: `/opt/homebrew/bin/npm test`
Expected: PASS (all suites: schema, layout, toExcalidraw, claude, animate, settings, app).

- [ ] **Step 9: Manual acceptance (the real test of the canvas + browser SDK)**

Run `/opt/homebrew/bin/npm run dev`. In the browser: open Settings, paste a real Claude key, then draw three prompts and watch each build live:
1. Architecture: "user uploads photo → API → S3, worker resizes, writes metadata to postgres, notifies via websocket"
2. Flowchart: "login: enter creds, validate; if wrong show error else load dashboard"
3. Mind map: "ideas for a weekend project: hardware, software, content, community"

Confirm: diagrams lay out tidily, arrows connect the right boxes, reveal is staged/animated. Then set a bad key → confirm the friendly "Check your Claude API key" message and Settings auto-opens.

- [ ] **Step 10: Commit**

```bash
/opt/homebrew/bin/git add src/App.tsx src/settings.ts src/__tests__/settings.test.ts src/__tests__/app.test.tsx
/opt/homebrew/bin/git commit -m "feat: app wiring, BYOK settings, live-draw pipeline, error UI"
```

---

### Task 8: README + static deploy config

**Files:**
- Create: `README.md`
- Modify: `vite.config.ts` (only if deploying to a GitHub Pages sub-path — add `base`)

**Interfaces:**
- Produces: user-facing docs + a build that deploys as a static site.

- [ ] **Step 1: Write `README.md`**

```markdown
# Sketchmind

Type a description, watch Claude draw the diagram live on an Excalidraw canvas —
system architectures, flowcharts, ER diagrams, mind maps, sequence flows.

**Bring your own key.** Sketchmind is a static site with no backend. Your Claude
API key is stored only in your browser's localStorage and sent only to Anthropic.
No server ever sees it.

> Security note: because this is a static BYOK app, your key is visible to anyone
> with access to this browser profile. Use a key you're comfortable with, and
> revoke it if the machine is shared.

## Run locally

    npm install
    npm run dev

Open the app, click **Settings**, paste your Claude API key, and start drawing.

## Build & deploy

    npm run build   # outputs static files to dist/

Deploy `dist/` to any static host (Vercel, Netlify, GitHub Pages). No env vars, no secrets.

## How it works

Claude returns a small semantic graph (nodes + edges) via structured outputs; the
app lays it out with dagre and renders it to Excalidraw shapes, revealed one by one.

## Tech

Vite · React · TypeScript · @excalidraw/excalidraw · @anthropic-ai/sdk · @dagrejs/dagre
```

- [ ] **Step 2: Verify build (manual)**

Run: `/opt/homebrew/bin/npm run build`
Expected: `dist/` is produced with no errors.

- [ ] **Step 3: Commit**

```bash
/opt/homebrew/bin/git add README.md vite.config.ts
/opt/homebrew/bin/git commit -m "docs: README with BYOK privacy note and deploy steps"
```

---

## Self-Review

**Spec coverage:**
- §1/§2 concept + pipeline → Tasks 3–7 (the full `prompt → graph → layout → skeleton → reveal` chain). ✓
- §3 five units → schema (T2), layout (T3), toExcalidraw (T4), claude (T5), animate (T6), App (T7). ✓
- §4 Claude API (parse + zodOutputFormat, default `claude-opus-4-8`, model dropdown, `dangerouslyAllowBrowser`, no streaming) → T5 + T7. ✓
- §5 client-side staged reveal → T6 (`buildRevealPlan` + `runReveal`). ✓
- §6 error handling table → T5 `DiagramError`/`mapError` + T7 `ERROR_TEXT` + auto-open settings on auth. ✓
- §7 testing (pure units TDD'd; pipeline test mocks both boundaries; manual acceptance) → tests in T2–T7 + T7 Step 9. ✓
- §8 stack/structure/deploy → T1 + T8. ✓
- §9 security/privacy (key in localStorage, README statement) → T7 settings + T8 README. ✓
- §10 YAGNI (no multiplayer/persistence/auth) → nothing in the plan adds them. ✓
- §11 open questions: (1) parse-vs-create → resolved to `messages.parse`; (2) dagre → used, elk not introduced; (3) arrow-binding shape → confirmed via skeleton `start:{id}`/`end:{id}` + Task 1 Step 3 `.d.ts` grep. ✓

**Placeholder scan:** No "TBD"/"handle errors appropriately"/"similar to Task N". Every code step shows complete code; the one manual smoke script (T5 S5) is full and explicitly deleted, not committed.

**Type consistency:** `DiagramSpec`/`PositionedSpec`/`NodeShape` defined in T2 and imported unchanged in T3–T7. `Skeleton` defined in T4, consumed in T6. Edge ids `edge-<i>` produced in T4 (`toSkeleton`) and referenced by T6 (`buildRevealPlan` + `runReveal`). `DiagramError.kind` values in T5 match `ERROR_TEXT` keys in T7. `updateScene({ elements })` used consistently in T6/T7 and the T7 mock. `ExcalidrawImperativeAPI` import path flagged for confirmation in T1 Step 3.

No issues found.
