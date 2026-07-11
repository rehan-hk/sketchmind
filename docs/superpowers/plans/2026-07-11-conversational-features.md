# Conversational SketchMind — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Turn SketchMind into a streaming conversational diagram partner: chat that answers *and* edits, architecture icons, and select-on-canvas-to-talk — with the diagram morphing on edits.

**Architecture:** One new provider method `respond()` (streaming; plain-text reply + optional `~~~DIAGRAM~~~` JSON tail) powers all three features. Selection maps canvas elements → node focus. Icons are an optional node field rendered via Excalidraw images (emoji fallback). Edits animate via a `runMorph` tween. Provider stays abstracted; both OpenAI (prod) and Agent Relay (dev) implement `respond`.

**Tech Stack:** existing — Vite 8 / React 19 / TS strict, `@excalidraw/excalidraw` 0.18, `openai` 6.x, zod v4, dagre. Dev provider = Agent Relay via `/relay` proxy (no key).

## Global Constraints

- **RAPID DEV, NO TESTS.** Implement source only; no `*.test.ts`, no test deps. Green bar = `/opt/homebrew/bin/npm run build` passes clean (tsc + vite). Behaviour is verified by the user's manual run against the Agent Relay in dev.
- **CLEAN CODE (explicit user requirement):** small focused modules with clear responsibilities; match the existing code's style, naming, and comment density; no dead code, no `any` beyond the existing eslint-disabled Excalidraw boundary; factor the tricky bits (stream splitting, SSE parse, morph loop) into named helpers, not inline tangles.
- **Provider stays abstracted:** UI/pipeline depend on `provider.ts` + `activeProvider`, never a concrete SDK. `respond` is added to the interface; both providers implement it identically via the shared `diagramPrompt.ts` helpers.
- **Streaming is required** for the reply (the product bar). Reuse `parseDiagramContent` for the diagram tail.
- **Each task ends build-green.** `generateDiagram` is kept through Task 1 and removed in Task 2 (when App switches to `respond`) so the build never breaks between tasks.
- **Machine node quirk:** prefix every shell command with `command_not_found_handler() { return 127; }; unset -f _load_nvm 2>/dev/null`; use `/opt/homebrew/bin/npm`. Commit each task; end messages with `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>` and set identity inline (`git -c user.name='Rehan' -c user.email='reyanabidin169@gmail.com'`).

---

### Task 1: Conversational provider foundation (interface + shared stream helper + both providers)

**Files:**
- Modify: `src/provider.ts`, `src/providers/diagramPrompt.ts`, `src/providers/openai.ts`, `src/providers/agentRelay.ts`

**Interfaces:**
- Produces on `provider.ts`: `Focus`, `TurnInput`, `TurnResult`, and `respond(input, apiKey, model, onReplyDelta?)` on `DiagramProvider`. Keep `generateDiagram` for now.
- Produces on `diagramPrompt.ts`: `ASSISTANT_SYSTEM_PROMPT`, `DELIM`, `buildTurnMessages(input): {role,content}[]`, `consumeTurnStream(deltas, onReplyDelta): Promise<TurnResult>`. Keep `parseDiagramContent`.

- [ ] **Step 1: Add turn types + `respond` to `provider.ts`**

Add above the interface, and a method inside `DiagramProvider` (keep everything already there, including `generateDiagram`):

```ts
import type { DiagramSpec } from "./schema";

export interface Focus {
  nodeIds: string[];
  labels: string[];
}
export interface TurnInput {
  messages: { role: "user" | "assistant"; text: string }[]; // oldest → newest, excluding system
  currentSpec: DiagramSpec | null;
  focus?: Focus;
}
export interface TurnResult {
  reply: string;
  diagram?: DiagramSpec | null; // present only when the diagram should change
}

// inside interface DiagramProvider { … }
  /** Conversational turn: streams the reply via onReplyDelta, returns reply + optional new diagram. */
  respond(
    input: TurnInput,
    apiKey: string,
    model: string,
    onReplyDelta?: (chunk: string) => void,
  ): Promise<TurnResult>;
```

- [ ] **Step 2: Add the assistant prompt + stream helpers to `diagramPrompt.ts`**

Keep the existing `SYSTEM_PROMPT` and `parseDiagramContent`. Add:

```ts
import type { TurnInput, TurnResult } from "../provider";

export const DELIM = "~~~DIAGRAM~~~";

export const ASSISTANT_SYSTEM_PROMPT = `You are SketchMind, a friendly diagramming partner. You can discuss the current diagram AND edit it.

Reply in plain prose, briefly (1-4 sentences) — this is a chat. THEN, only if the diagram should change, output a line containing exactly ${DELIM} followed by the FULL updated diagram as JSON.

The JSON graph shape:
{"kind":"flowchart"|"architecture"|"er"|"mindmap"|"sequence","direction":"TB"|"LR"(optional),"nodes":[{"id":string,"label":string,"shape":"rect"|"diamond"|"ellipse"(optional),"icon":IconName(optional, architecture nodes)}],"edges":[{"from":nodeId,"to":nodeId,"label":string(optional)}]}

IconName is one of: database, service, api, gateway, queue, cache, storage, cloud, function, load_balancer, cdn, auth, user, browser, mobile, email, analytics, container, external, config.

Rules:
- Answer questions about the diagram WITHOUT emitting ${DELIM} (leave it unchanged).
- When you edit, emit ${DELIM} then the WHOLE graph (not a patch), keeping unchanged nodes' ids stable so they animate in place.
- Keep ids short snake_case and stable across turns. Labels ≤ 6 words. 4-15 nodes.
- For kind "architecture", set an "icon" on each node from the list above.
- If the user has SELECTED nodes (given as focus), scope your answer/edit to them.`;

/** Build the chat messages: system + prior turns + a final user turn carrying the current graph + focus as context. */
export function buildTurnMessages(input: TurnInput): { role: "system" | "user" | "assistant"; content: string }[] {
  const msgs: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: ASSISTANT_SYSTEM_PROMPT },
  ];
  for (const m of input.messages.slice(0, -1)) {
    msgs.push({ role: m.role, content: m.text });
  }
  const last = input.messages[input.messages.length - 1];
  const ctx: string[] = [];
  ctx.push(input.currentSpec ? `Current diagram JSON:\n${JSON.stringify(input.currentSpec)}` : "There is no diagram yet.");
  if (input.focus && input.focus.labels.length) {
    ctx.push(`The user has selected: ${input.focus.labels.join(", ")} (node ids: ${input.focus.nodeIds.join(", ")}). Scope your response to these.`);
  }
  msgs.push({ role: "user", content: `${ctx.join("\n\n")}\n\nUser: ${last?.text ?? ""}` });
  return msgs;
}

/**
 * Consume a stream of content deltas. Everything before DELIM is the reply
 * (forwarded live via onReplyDelta, delimiter never shown); everything after
 * DELIM is parsed as the diagram. Handles DELIM straddling chunk boundaries by
 * withholding a tail guard of DELIM.length-1 chars until it's safe to emit.
 */
export async function consumeTurnStream(
  deltas: AsyncIterable<string>,
  onReplyDelta?: (chunk: string) => void,
): Promise<TurnResult> {
  let full = "";
  let emitted = 0; // chars of the reply already forwarded
  let delimAt = -1;

  const flushReply = (final: boolean) => {
    if (delimAt === -1) delimAt = full.indexOf(DELIM);
    const replyEnd = delimAt === -1 ? (final ? full.length : Math.max(0, full.length - (DELIM.length - 1))) : delimAt;
    if (replyEnd > emitted) {
      onReplyDelta?.(full.slice(emitted, replyEnd));
      emitted = replyEnd;
    }
  };

  for await (const d of deltas) {
    full += d;
    if (delimAt === -1) flushReply(false);
  }
  flushReply(true);

  const reply = (delimAt === -1 ? full : full.slice(0, delimAt)).trim();
  let diagram: TurnResult["diagram"];
  if (delimAt !== -1) {
    const tail = full.slice(delimAt + DELIM.length).trim();
    if (tail) {
      try {
        diagram = parseDiagramContent(tail);
      } catch {
        diagram = null; // keep the reply; drop an unparseable diagram (App surfaces a soft note)
      }
    }
  }
  return { reply, diagram };
}
```

- [ ] **Step 3: Implement streaming `respond` in `providers/openai.ts`**

Keep `generateDiagram`, `mapError`, `MODELS`. Add (drop `response_format` — output is text+delimiter, not pure JSON):

```ts
import { ASSISTANT_SYSTEM_PROMPT, buildTurnMessages, consumeTurnStream } from "./diagramPrompt";
import type { TurnInput, TurnResult } from "../provider";
// ASSISTANT_SYSTEM_PROMPT is already embedded via buildTurnMessages; import only what's used.

  async respond(input: TurnInput, apiKey: string, model: string, onReplyDelta?): Promise<TurnResult> {
    if (!apiKey.trim()) throw new DiagramError("auth", "Add your OpenAI API key");
    const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true });
    let stream;
    try {
      stream = await client.chat.completions.create({
        model,
        max_completion_tokens: 8000,
        reasoning_effort: "low",
        stream: true,
        messages: buildTurnMessages(input),
      });
    } catch (err) {
      throw mapError(err);
    }
    async function* deltas() {
      for await (const chunk of stream) {
        const c = chunk.choices[0]?.delta?.content;
        if (c) yield c;
      }
    }
    const result = await consumeTurnStream(deltas(), onReplyDelta);
    if (!result.reply && !result.diagram) throw new DiagramError("refusal", "The model returned nothing");
    return result;
  },
```
(Remove the now-unused `ASSISTANT_SYSTEM_PROMPT` import if `buildTurnMessages` covers it — keep imports tight; build will flag unused.)

- [ ] **Step 4: Implement streaming `respond` in `providers/agentRelay.ts`**

Keep `generateDiagram`, `MODELS`. Add an SSE reader + `respond`:

```ts
import { buildTurnMessages, consumeTurnStream } from "./diagramPrompt";
import type { TurnInput, TurnResult } from "../provider";

async function* sseContent(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice(5).trim();
      if (payload === "[DONE]") return;
      try {
        const c = JSON.parse(payload)?.choices?.[0]?.delta?.content;
        if (c) yield c as string;
      } catch {
        // ignore keep-alive / non-JSON lines
      }
    }
  }
}

  async respond(input: TurnInput, _apiKey: string, model: string, onReplyDelta?): Promise<TurnResult> {
    let res: Response;
    try {
      res = await fetch("/relay/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, stream: true, messages: buildTurnMessages(input) }),
      });
    } catch {
      throw new DiagramError("network", "Agent Relay is unreachable");
    }
    if (res.status === 429) throw new DiagramError("rate", "Relay concurrency limit");
    if (!res.ok || !res.body) throw new DiagramError("network", `Relay returned ${res.status}`);
    const result = await consumeTurnStream(sseContent(res), onReplyDelta);
    if (!result.reply && !result.diagram) throw new DiagramError("refusal", "The relay returned nothing");
    return result;
  },
```

- [ ] **Step 5: Build**

Run: `/opt/homebrew/bin/npm run build`
Expected: passes clean. (App still uses `generateDiagram`; providers now satisfy the extended interface.)

- [ ] **Step 6: Commit**

```bash
/opt/homebrew/bin/git add -A && /opt/homebrew/bin/git -c user.name='Rehan' -c user.email='reyanabidin169@gmail.com' commit -m "feat: streaming conversational respond() on the provider interface"
```

---

### Task 2: App + ChatPanel — streaming conversational chat

**Files:**
- Modify: `src/history.ts`, `src/App.tsx`, `src/components/ChatPanel.tsx`
- Then remove `generateDiagram` from `src/provider.ts`, `src/providers/openai.ts`, `src/providers/agentRelay.ts`, `src/providers/diagramPrompt.ts` (old `SYSTEM_PROMPT` if now unused)

**Interfaces:**
- Consumes: `activeProvider.respond`, `TurnInput` from Task 1.
- Produces: `ChatMessage.status` gains `"streaming"`; App drives a streaming assistant message and routes a returned diagram to the canvas (via existing `runReveal` for now — Task 5 adds morph).

- [ ] **Step 1: `history.ts` — add streaming status**

Change `status?: "thinking" | "plotting" | "done" | "error"` → add `"streaming"`.

- [ ] **Step 2: `App.tsx` — conversational streaming onSend**

Replace the body of `onSend` so it: builds `TurnInput.messages` from the active sketch's prior messages + the new user text; calls `activeProvider.respond(input, apiKey, model, onDelta)` where `onDelta` appends to the assistant message text and flips status `thinking → streaming`; on resolve, if `result.diagram` → set status `plotting`, draw it (existing `runReveal` path), then `done` with `meta`; if only a reply → `done`. Keep the existing sketch-creation / `patchMessage` machinery. Diagram persists to `sketch.spec` only when one was returned. Example core:

```ts
const priorMessages = (existingSketch?.messages ?? []).map((m) => ({ role: m.role, text: m.text }));
const input: TurnInput = {
  messages: [...priorMessages, { role: "user", text: prompt }],
  currentSpec: existingSketch?.spec ?? null,
  focus, // Task 3 provides this; default undefined for now
};
const result = await activeProvider.respond(input, apiKey, model, (chunk) => {
  patchMessage(sketchId, botMsg.id, (m) => ({ status: "streaming", text: (m.text ?? "") + chunk }));
});
```
Note: `patchMessage` currently takes a partial object; extend it to also accept an updater function `(m) => Partial<ChatMessage>` (cleanest for append). Keep it small and typed. After the loop, if `result.diagram` draw it and set the plot `meta`; else finalize the reply. On `DiagramError` keep any streamed reply text and append the error note.

- [ ] **Step 3: `ChatPanel.tsx` — streaming reply bubble**

In `Message`, for assistant messages render `msg.text` as a prose bubble whenever it's non-empty (with a blinking caret while `status === "streaming"`). Keep the existing plot card (thinking/plotting/done-meta/error) beneath it. The empty-state, composer, and history stay as-is.

- [ ] **Step 4: Remove `generateDiagram`**

Delete `generateDiagram` from the interface and both providers, and the now-unused old `SYSTEM_PROMPT` in `diagramPrompt.ts` if nothing references it. `grep -rn "generateDiagram" src` → expect no hits.

- [ ] **Step 5: Build + commit**

`/opt/homebrew/bin/npm run build` (green), then commit `feat: streaming conversational chat UI; retire generateDiagram`.

---

### Task 3: Select on canvas → focus

**Files:**
- Modify: `src/App.tsx`, `src/components/ChatPanel.tsx`

**Interfaces:**
- Produces: App tracks `focus: Focus | null` from Excalidraw selection and passes it into `respond`. ChatPanel shows a focus chip + adapts the placeholder.

- [ ] **Step 1: App — selection tracking (debounced, id-set gated)**

Add `onChange` to `<Excalidraw>`. Track the selected-id set; only recompute focus when the set changes. Map to nodes/edges against `active?.spec`:

```ts
const lastSel = useRef<string>("");
function onCanvasChange(_els: unknown, appState: { selectedElementIds?: Record<string, boolean> }) {
  const ids = Object.keys(appState.selectedElementIds ?? {}).filter((k) => appState.selectedElementIds![k]).sort();
  const key = ids.join(",");
  if (key === lastSel.current) return;
  lastSel.current = key;
  const spec = active?.spec;
  if (!spec || ids.length === 0) { setFocus(null); return; }
  const byId = new Map(spec.nodes.map((n) => [n.id, n.label]));
  const nodeIds: string[] = [];
  const labels: string[] = [];
  for (const raw of ids) {
    // shapes: element id == node id; labels: element id != node id but its container is the node
    // (we can only see element ids here, so match node ids directly; label elements share the node id via containerId,
    //  which Excalidraw reports as the CONTAINER's selection too — selecting a label selects its container)
    if (byId.has(raw) && !nodeIds.includes(raw)) { nodeIds.push(raw); labels.push(byId.get(raw)!); }
  }
  setFocus(nodeIds.length ? { nodeIds, labels } : null);
}
```
(If testing shows label-clicks report the text element id rather than the container, extend the map to also index by scanning scene elements for `containerId`; note this in the report.) Pass `focus ?? undefined` into the `respond` call from Task 2.

- [ ] **Step 2: ChatPanel — focus chip**

Add a `focus` prop (`{ labels: string[] } | null`) and an `onClearFocus` prop. Render a chip row above the composer when focus is set — "About: {labels.join(', ')} ✕" — and change the composer placeholder to `Ask about {labels.join(', ')}…`. Clearing calls `onClearFocus` (App clears focus and best-effort deselects via `apiRef.current?.updateScene` / `setActiveTool`).

- [ ] **Step 3: Build + commit** — green, then `feat: select nodes on canvas to scope the conversation`.

---

### Task 4: Architecture icons (spike first, then implement)

**Files:**
- Create: `src/diagramIcons.ts`
- Modify: `src/schema.ts`, `src/layout.ts`, `src/toExcalidraw.ts`

**Interfaces:**
- Produces: `IconName` type + `ICONS: Record<IconName,string>` (SVG) + `iconDataUrl(name)`; nodes gain `icon?`; iconed nodes render an icon (image or emoji fallback).

- [ ] **Step 1: SPIKE — can Excalidraw render an image via the skeleton + files?**

Before building, verify in the dev app (or a scratch call) whether `convertToExcalidrawElements` accepts an image skeleton and whether `updateScene({ elements, files })` renders it, using a tiny data-URL PNG/SVG. Record the finding in the report. **Decision:** if images work → implement the image path (Step 4a); if not → implement the emoji-glyph fallback (Step 4b). Do NOT build both.

- [ ] **Step 2: `schema.ts` — icon field**

Add `IconName` (union of the 20 names) and `icon: z.enum([...]).optional()` on the node object; add `icon?: IconName` to `PositionedNode`; carry it through `layout` output. Keep `validateAndRepairSpec` behavior.

- [ ] **Step 3: `diagramIcons.ts` — registry**

```ts
export type IconName = "database" | "service" | "api" | "gateway" | "queue" | "cache" | "storage" | "cloud" | "function" | "load_balancer" | "cdn" | "auth" | "user" | "browser" | "mobile" | "email" | "analytics" | "container" | "external" | "config";

// 24x24 single-stroke SVGs matching src/components/icons.tsx voice. currentColor is replaced with a concrete stroke at data-url time.
export const ICONS: Record<IconName, string> = { /* … each an inline <svg>…</svg> string … */ };

export function iconDataUrl(name: IconName, stroke = "#1e1e1e"): string {
  const svg = ICONS[name].replace(/currentColor/g, stroke);
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}
```
Provide all 20 SVGs (simple, recognizable: e.g. database = stacked ellipses, queue = stacked bars, cache = lightning, user = head+shoulders, cloud = cloud outline, etc.). Keep them terse and consistent.

- [ ] **Step 4a: Image path** (if spike passed) — `layout.ts`: when any node has an icon, add ~14px to node height and a small min-width so the icon + label fit. `toExcalidraw.ts`: for an iconed node, additionally emit an image skeleton (`type:"image"`, `fileId`, positioned top-left inside the box) and collect a `files` map (`fileId → { mimeType:"image/svg+xml", dataURL: iconDataUrl(icon), id: fileId }`). Export the files alongside the skeletons so `animate.ts` can pass them to `updateScene({ elements, files })`. Offset the label right/below so it doesn't overlap the icon.

- [ ] **Step 4b: Emoji fallback** (if spike failed) — map each `IconName` → an emoji; in `toExcalidraw`, prefix the node label with the emoji (`"🗄️  Postgres"`). No files, no image elements, no layout change beyond a hair of width. Simpler and robust.

- [ ] **Step 5: Prompt** — the `ASSISTANT_SYSTEM_PROMPT` already lists `IconName` and asks for icons on architecture nodes (Task 1). Confirm the enum here matches that list exactly.

- [ ] **Step 6: Build + commit** — green, then `feat: semantic icons for architecture diagrams (<image|emoji> path)`.

---

### Task 5: Morph animation on edit

**Files:**
- Modify: `src/animate.ts`, `src/App.tsx`

**Interfaces:**
- Produces: `runMorph(api, prevPositioned, nextPositioned, opts?)` — tweens kept nodes to new positions, draws in added nodes/edges, fades removed. App routes: first draw (no prior spec) → `runReveal`; edit (prior spec existed) → `runMorph`.

- [ ] **Step 1: `animate.ts` — `runMorph`**

Diff `prev` vs `next` node ids → `kept / added / removed`. Convert `next` skeletons once (ids stable). Algorithm:
1. Snapshot current scene elements' positions by id (from prev) — or read `api.getSceneElements()`.
2. **Removed:** animate opacity → 0 over ~200ms, then exclude.
3. **Kept:** over ~400ms ease-out, `requestAnimationFrame` loop interpolating each kept node element's `x,y` (and its bound label + connected arrows' points) from prev→next; `updateScene` each frame.
4. **Added:** after the tween, reveal added nodes + their edges with the existing staged `runReveal` logic (opacity/scale in).
Keep the rAF loop in a small named helper (`tween(from, to, ms, onFrame)`); no inline frame math sprawl. Provide a `stepMs`/easing default. If integrating routed arrow points during tween is too costly, tween node boxes and re-route edges only at the final frame (documented tradeoff).
**Fallback:** if morph destabilizes, `runMorph` may delegate to a full `runReveal(next)` — keep that switch obvious.

- [ ] **Step 2: `App.tsx` — route edit vs first draw**

When `result.diagram` arrives: if the sketch already had a `spec`, `layout` both prev and next and call `runMorph`; else `runReveal`. Then `fitView()`. Persist `next` to `sketch.spec`.

- [ ] **Step 3: Build + commit** — green, then `feat: morph the diagram on edits (tween kept nodes, draw new ones)`.

---

## Self-Review

**Spec coverage:** §2 respond/streaming → T1. §3 chat UI/streaming → T2. §4 icons (spike+impl) → T4. §5 selection→focus → T3. §6 morph → T5. §7 error handling → T1 (`consumeTurnStream` drops bad diagram, keeps reply) + T2 (error note keeps streamed text). §8 build-only verification → every task's build step + T4 spike. ✓

**Placeholder scan:** the icon SVG bodies and some JSX are described rather than fully spelled (rapid mode, capable implementers reading existing files) — but every *contract* (signatures, the stream-split algorithm, SSE parse, selection mapping, morph algorithm) is concrete code. The one genuine branch (image vs emoji) is gated by the Step-1 spike, not left open. No "TBD"/"handle errors appropriately".

**Type consistency:** `Focus`/`TurnInput`/`TurnResult` defined in `provider.ts` (T1) and consumed unchanged in `diagramPrompt.ts` (T1), `App.tsx` (T2/T3). `IconName` defined in `schema.ts`/`diagramIcons.ts` (T4) and referenced in the prompt list (T1) — Step 5 of T4 forces them to match. `ChatMessage.status` union extended once (T2) and used in ChatPanel (T2). `respond` signature identical across interface + both providers.
