# Sketchmind — AI Diagrammer on Excalidraw (v1 Design)

**Date:** 2026-07-11
**Status:** Approved design → spec
**Working name:** Sketchmind (rename-friendly; not load-bearing anywhere in code)

## 1. What we're building

An open-source, single-page web app where you **type a description and watch a diagram draw itself live** on an Excalidraw canvas: system architectures, flowcharts, ER diagrams, mind maps, sequence flows.

- **v1 = solo, no backend, no database.** Static site. Bring-your-own-key (BYOK): the user pastes their own Claude API key; it lives only in their browser and calls go browser → Anthropic directly. No server ever sees the key because there is no server.
- **v2 (out of scope here)** = multiplayer via the Socket.IO stack. v1 must not paint us into a corner, but we build none of it now.

**Why this shape:** viral-friendly (fork → `npm i` → paste key → works in 2 minutes), zero hosting cost/liability for the author, and it showcases real-time-feeling AI on a beloved OSS canvas.

## 2. Core architectural insight

Claude **never emits Excalidraw JSON.** It emits a small, well-defined **semantic graph** (`nodes` + `edges`). Our own code lays it out and converts it to Excalidraw shapes.

```
prompt ─► Claude (structured JSON) ─► auto-layout ─► Excalidraw elements ─► animated reveal
"chat app: react → socket server → redis, + postgres"
```

This keeps model output reliable (a tiny schema, not hundreds of x/y coordinates it would get wrong) and keeps diagrams always tidy (layout is deterministic, done by a real graph-layout library).

## 3. The pipeline as five isolated units

Each boundary is a plain data structure, so every unit is understandable and testable on its own.

| Unit | File | Input → Output | Responsibility | Depends on |
|---|---|---|---|---|
| LLM call | `src/claude.ts` | `(prompt, key, model)` → `DiagramSpec` | Call Claude with a JSON-schema-constrained output; return a validated `{nodes, edges}` graph. Streams under the hood for timeout safety. | `@anthropic-ai/sdk`, `src/schema.ts` |
| Schema/types | `src/schema.ts` | — | Single source of truth: the `DiagramSpec` JSON schema (for the API) + its TypeScript type + the diagram-kind enum. | none |
| Layout (pure) | `src/layout.ts` | `DiagramSpec` → `PositionedSpec` | Run dagre to assign `{x, y, w, h}` to every node and route edges. No React, no canvas. | `@dagrejs/dagre` |
| Mapper (pure) | `src/toExcalidraw.ts` | `PositionedSpec` → `ExcalidrawElement[]` | Map nodes → rectangles + bound text, edges → arrows with `startBinding`/`endBinding`. The fiddly part, isolated for hard testing. | `@excalidraw/excalidraw` (skeleton/util types only) |
| Reveal | `src/animate.ts` | `(elements[], api)` → canvas mutations | Push shapes onto the canvas in stages via `excalidrawAPI.updateScene`, with an "agent cursor" gliding to each new shape. This is the real-time-feeling layer. | `@excalidraw/excalidraw` API |

`src/App.tsx` is the only stateful/UI unit: prompt bar, model + key settings (persisted to `localStorage`), and it wires `claude → layout → toExcalidraw → animate`.

### Data structures (the contracts between units)

```ts
// src/schema.ts
type DiagramKind = "flowchart" | "architecture" | "er" | "mindmap" | "sequence";

interface DiagramSpec {
  kind: DiagramKind;
  direction?: "TB" | "LR";                 // hint for layout; default per kind
  nodes: { id: string; label: string; group?: string; shape?: "rect" | "diamond" | "ellipse" }[];
  edges: { from: string; to: string; label?: string }[];
}

// src/layout.ts output
interface PositionedNode { id: string; label: string; x: number; y: number; w: number; h: number; shape?: string }
interface PositionedSpec { nodes: PositionedNode[]; edges: { from: string; to: string; label?: string }[]; }
```

The JSON schema handed to Claude mirrors `DiagramSpec` and is marked strict so the model must return exactly this shape.

## 4. Claude API usage (grounded in current API)

- **SDK:** `@anthropic-ai/sdk`, instantiated in the browser with `new Anthropic({ apiKey, dangerouslyAllowBrowser: true })`. The SDK sets the `anthropic-dangerous-direct-browser-access` header so Anthropic's API accepts the cross-origin call. **Verify this browser path still works at build time** (spin up the dev server and make one real call before building the rest).
- **Model:** default `claude-opus-4-8`. A settings dropdown lets the user switch to `claude-sonnet-5` or `claude-haiku-4-5` for cheaper/faster generation on their own key. (Model is user-configurable specifically because it's their key and their latency/cost trade-off.)
- **Structured output:** constrain the response with `output_config: { format: { type: "json_schema", schema } }` (the current API — not the deprecated `output_format`). This forces a valid `DiagramSpec`. Prefer `client.messages.parse()` with a Zod schema if it cleanly gives us both the API constraint and a validated typed object in one call; otherwise `messages.create` + `output_config` + a manual Zod parse.
- **Streaming:** use `client.messages.stream(...)` + `getFinalMessage()` so large diagrams don't hit request timeouts. We consume the **final** structured object — we do **not** parse half-finished JSON mid-stream (see §5).
- **Thinking:** `thinking: { type: "adaptive" }` is fine for the harder "turn this description into a good graph" reasoning.

## 5. The real-time feel (deliberately client-side)

The "watch it draw" effect is a **client-side animation of the fully-received graph**, not token-streaming of JSON:

1. Get the complete `DiagramSpec` back.
2. Lay it out (dagre) → full `ExcalidrawElement[]`.
3. `animate.ts` reveals elements in stages (~150 ms apart): node, its text, then its incoming edges, with an "agent cursor" moving to each. `excalidrawAPI.updateScene({ elements })` is called with a growing slice each tick.

Rationale: parsing partial strict-JSON mid-stream is fragile and buys nothing visually here — the animation already sells "alive." True op-streaming returns in v2 (multiplayer), where the socket layer makes it worthwhile.

## 6. Error handling

Typed SDK errors → friendly, specific UI. Nothing fails silently.

| Condition | Detection | UI |
|---|---|---|
| No key / invalid key | `AuthenticationError` (401) | "Check your Claude API key" + open settings |
| Rate limit / overloaded | `RateLimitError` (429) / 529 | "Claude is busy — retry" with a retry button |
| Model refused | `stop_reason: "refusal"` | "Couldn't draw that — try rephrasing" |
| Truncated | `stop_reason: "max_tokens"` | Same, + suggest a smaller/simpler ask |
| Malformed graph (edge → missing node id) | Post-parse validation in `claude.ts` | Drop/repair dangling edges, warn in console; never crash the canvas |
| Empty prompt | UI guard | "Draw" button disabled |
| Network/CORS failure | thrown fetch error | "Couldn't reach Anthropic — check network/key" |

## 7. Testing

- **Pure units get real unit tests** (Vitest), no API/DOM:
  - `layout.ts`: fixture `DiagramSpec` → assert every node has finite non-overlapping-ish coords and every edge references existing nodes.
  - `toExcalidraw.ts`: fixture `PositionedSpec` → assert element count, that arrows carry valid `startBinding`/`endBinding` ids, and text is bound to its rectangle.
- **Pipeline test:** mock `claude.ts` to return a fixture `DiagramSpec`; assert `App` drives `updateScene` and the final scene has the expected element count.
- **Manual acceptance:** `npm run dev`, paste a key, type three prompts (an architecture, a flowchart, a mind map); watch each draw; confirm friendly errors on a bad key.

## 8. Stack, structure, deploy

**Stack:** Vite + React + TypeScript · `@excalidraw/excalidraw` · `@anthropic-ai/sdk` · `@dagrejs/dagre` · Vitest.

```
sketchmind/
├── src/
│   ├── App.tsx          # UI + wiring + settings (key/model in localStorage)
│   ├── claude.ts        # LLM call → DiagramSpec
│   ├── schema.ts        # DiagramSpec schema + TS types + kinds
│   ├── layout.ts        # pure: DiagramSpec → PositionedSpec
│   ├── toExcalidraw.ts   # pure: PositionedSpec → ExcalidrawElement[]
│   ├── animate.ts        # staged reveal + agent cursor
│   └── main.tsx
├── src/__tests__/       # layout, toExcalidraw, pipeline
├── docs/superpowers/specs/…
├── index.html
├── package.json
└── README.md            # states plainly: your key never leaves your browser
```

**Deploy:** `npm run build` → static `dist/` → Vercel / Netlify / GitHub Pages. No env vars, no secrets in the repo.

## 9. Security & privacy notes

- The Claude API key is **user-supplied**, stored in **their** `localStorage`, and sent **only** to Anthropic. The README must state this in plain language and warn that BYOK keys on a static site are visible to anyone with access to that browser profile.
- No analytics, no telemetry, no third-party calls in v1 beyond Anthropic.
- `dangerouslyAllowBrowser` is intentional and correct for a BYOK tool, but the name is a reminder: never ship a shared/author-owned key in client code.

## 10. Explicitly out of scope for v1 (YAGNI)

Multiplayer / Socket.IO, persistence/save-load beyond the browser session, auth/accounts, a server-side key proxy, export pipelines beyond Excalidraw's built-in export, editing the graph by re-prompting a specific node. All are v2+ candidates and must not add code or dependencies now.

## 11. Open questions to resolve during planning

1. `messages.parse()` + Zod vs. `messages.create()` + raw `output_config` — pick whichever gives one validated object with least ceremony; confirm against the SDK at build time.
2. dagre vs. elkjs — start with dagre (lighter, simpler); revisit only if layouts look bad for a diagram kind.
3. Exact Excalidraw arrow-binding shape — confirm against the installed `@excalidraw/excalidraw` version's element types (this is the known-fiddly bit).
