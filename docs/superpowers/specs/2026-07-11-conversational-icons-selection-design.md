# Sketchmind — Conversational chat + Architecture icons + Selection-aware editing (Design)

**Date:** 2026-07-11
**Status:** Approved design → spec
**Builds on:** the shipped v1 (provider-abstracted diagram generator with chat-log UI, OpenAI prod / Agent Relay dev).

## 1. Goal & UX bar

Turn SketchMind from a one-shot "describe → draw" tool into a **conversational diagram partner**:

1. **Chat** — talk *with* it. It answers questions about the diagram AND edits/redraws it, deciding per message. Replies **stream** token-by-token.
2. **Architecture icons** — nodes carry a semantic icon (database, queue, cache, gateway…); architecture diagrams look like real architecture diagrams.
3. **Select & talk** — select node(s) on the canvas and the next message is scoped to them ("make this async", "why is this a bottleneck?").

The bar is *amazing product experience*: streaming replies, a diagram that **morphs** on edits (existing nodes glide to new positions, new nodes draw in), and a selection interaction that feels native.

## 2. Core change — the provider becomes a streaming conversational turn

Replace `generateDiagram(prompt, key, model) → DiagramSpec` with a single conversational method every provider implements:

```ts
// provider.ts
export interface Focus { nodeIds: string[]; labels: string[]; }
export interface TurnInput {
  messages: { role: "user" | "assistant"; text: string }[]; // full conversation so far, oldest→newest
  currentSpec: DiagramSpec | null;                           // the diagram currently on the canvas
  focus?: Focus;                                              // selected nodes, if any
}
export interface TurnResult { reply: string; diagram?: DiagramSpec | null; }

export interface DiagramProvider {
  // …existing id/name/keyLabel/requiresKey/models/defaultModel/errorText…
  respond(
    input: TurnInput,
    apiKey: string,
    model: string,
    onReplyDelta?: (chunk: string) => void, // called with each streamed reply token
  ): Promise<TurnResult>;
}
```

`generateDiagram` is retired; the first message is just a `respond` turn with `currentSpec: null`.

### Wire format (avoids partial-JSON streaming)
The model is instructed to output a **plain-text reply first**, then — only when the diagram should change — a delimiter line and the JSON graph:

```
<conversational reply, streamed>
~~~DIAGRAM~~~
{ "kind": …, "nodes": […], "edges": […] }
```

No delimiter → reply only, canvas unchanged. A shared helper consumes the raw content stream:

```ts
// diagramPrompt.ts (shared by both providers)
export const DELIM = "~~~DIAGRAM~~~";
export async function consumeTurnStream(
  deltas: AsyncIterable<string>,
  onReplyDelta?: (chunk: string) => void,
): Promise<TurnResult>
```
It accumulates text; everything before `DELIM` is the reply (forwarded to `onReplyDelta` as it arrives, split cleanly so the delimiter itself is never shown); everything after `DELIM` is fed to the existing `parseDiagramContent`. If no diagram tail, `diagram` is `undefined`.

### Streaming per provider
- **OpenAI** (`providers/openai.ts`): `client.chat.completions.create({ model, max_completion_tokens, reasoning_effort:"low", stream: true, messages })` → `for await (const chunk of stream)` yielding `chunk.choices[0]?.delta?.content`. **No `response_format` json_object** (output is text+delimiter, not pure JSON).
- **Agent Relay** (`providers/agentRelay.ts`): `fetch("/relay/v1/chat/completions", { … body: { …, stream: true } })`, read the SSE body (`ReadableStream` → decode → split on `\n\n` → `data:` lines → `delta.content`; stop on `data: [DONE]`). If SSE proves troublesome in dev, the relay may fall back to a non-streaming call that invokes `onReplyDelta` once with the full reply — acceptable for the dev provider only.

Both feed their delta stream into `consumeTurnStream`. The messages array sent to the model = a system prompt (below) + the conversation, with the **current diagram JSON and focus injected into the latest user turn** as context.

## 3. Feature 1 — conversational chat

**System prompt** (new, in `diagramPrompt.ts`): a "diagramming assistant" persona. It (a) answers questions about the current diagram conversationally and concisely, (b) edits/redraws when asked, emitting the `~~~DIAGRAM~~~` tail with the FULL updated graph, (c) leaves the diagram unchanged (no tail) for pure Q&A. It receives the current graph JSON and, when present, the focus (selected node labels/ids) and must scope edits/answers to them. Reply stays short (1–4 sentences) — this is a chat, not an essay.

**App.onSend(prompt):**
- Build `TurnInput.messages` from the active sketch's prior messages + the new user text; pass `currentSpec = active.spec`, `focus`.
- Create the assistant `ChatMessage` with `status: "thinking"`; on first `onReplyDelta`, flip to `status: "streaming"` and append tokens to `text` live.
- On resolve: if `result.diagram` present → `status: "plotting"`, morph the canvas (§6), then `status: "done"` with plot `meta`; else `status: "done"` (reply only).
- On throw → `status: "error"` with the provider's error text (existing DiagramError mapping).

**ChatMessage** (history.ts) gains a `"streaming"` status; assistant `text` now holds the real reply (streamed). The plot-status card still renders when a draw happened (keep `meta`).

**ChatPanel.Message:** render assistant `text` as a normal chat bubble (with a blinking caret while `streaming`); show the plot card (kind/nodes/edges/ms) beneath it when `meta` exists.

## 4. Feature 2 — architecture icons

- **schema.ts:** add `icon?: IconName` to each node. `IconName` = a fixed enum of ~20 semantic icons: `database, service, api, gateway, queue, cache, storage, cloud, function, load_balancer, cdn, auth, user, browser, mobile, email, analytics, container, external, config`.
- **diagramIcons.ts (new):** `Record<IconName, string>` of inline SVG (18–20px, single-stroke, matching the app's hand-drawn `icons.tsx` voice) + `iconDataUrl(name): string` (SVG → `data:image/svg+xml;base64,…`).
- **Prompt:** for `kind:"architecture"` (and where sensible elsewhere), instruct the model to set `icon` on each node from the enum; ignore unknown values.
- **Rendering — SPIKE FIRST:** verify Excalidraw renders an image element via the skeleton + `files` map (`updateScene({ elements, files })`, element `{type:"image", fileId,…}` or the skeleton equivalent). If it works: place a ~22px icon image at the node's top-left, and give the node label a left offset / the node a bit more height so text doesn't collide. If images fight the skeleton API: **fallback** = prepend a mapped emoji glyph to the label (🗄️ database, ⚙️ service, 📩 queue, ⚡ cache, …) via a text element — still readable, zero image risk. The spike decides; the spec ships whichever works.
- **layout.ts:** reserve icon space (a few px of node height / min-width) when any node has an icon.

## 5. Feature 3 — select on canvas & talk about it

- **App:** pass `onChange={(els, appState) => …}` to `<Excalidraw>`. Read `appState.selectedElementIds`. **Debounce + gate:** keep the last selected-id set; only recompute when it changes (onChange fires on every pointer move).
- **Mapping:** for each selected element id, resolve a node when `element.id` is a node id OR `element.containerId` is a node id; resolve an edge when the id matches `edge-<n>`. Build `focus = { nodeIds, labels }` from the active spec (labels are what the user sees; ids are what the model needs). Edges can be summarized as "the edge from A to B".
- **ChatPanel:** a **focus chip** row above the composer — "About: API Gateway, Cache ✕" — clearable; when focus is set the placeholder becomes "Ask about {labels}…". Clearing focus also deselects on canvas (best-effort).
- **respond():** `focus` flows into the latest-turn context so the model scopes its answer/edit.

## 6. Animation — morph on edit (the "amazing" part)

First draw (currentSpec was null) → existing `runReveal` (staged draw-in). An **edit** (currentSpec existed) → new `runMorph`:

```ts
// animate.ts
export async function runMorph(
  api, prevPositioned: PositionedSpec, nextPositioned: PositionedSpec, opts?: { onStep?… }
): Promise<void>
```
- **Diff by node id:** `kept` (in both), `added` (new only), `removed` (old only). Recompute layout for `next` (dagre re-lays-out all — expected).
- **Removed** nodes/their edges → quick fade/opacity to 0, then drop.
- **Kept** nodes → **tween** their Excalidraw elements from old (x,y) to new (x,y) over ~350–450ms ease-out via a `requestAnimationFrame` loop calling `updateScene` with interpolated positions; their edges re-route to the tweened endpoints.
- **Added** nodes/edges → draw in (scale/opacity pop) after the tween settles.
- **Fallback** (if morph is too fiddly under time): full `runReveal` of the new diagram. Spec the morph; keep the fallback one function-swap away.

`fitView()` runs after morph settles.

## 7. Error handling

Reuse `DiagramError` kinds + per-provider `errorText`. New cases: a stream that yields no reply text → `refusal`; a malformed diagram tail → `parse` (reply still shows — we keep the reply, drop the bad diagram, and surface a soft "couldn't update the drawing" note rather than nuking the turn). Streaming/network failures mid-stream → `network`, preserving any partial reply already shown.

## 8. Testing

Rapid-dev, no automated tests: verified by `npm run build` (tsc) + manual run against the Agent Relay in dev. The **icon-image spike** is the one explicit build-time verification. Manual acceptance script covers: a Q&A turn (reply streams, no redraw), an edit turn (reply + morph), an architecture prompt (icons render), and select-a-node-then-edit (focus scoping).

## 9. Files touched

- `provider.ts` — `Focus`, `TurnInput`, `TurnResult`, `respond` on the interface (drop/retire `generateDiagram`).
- `providers/diagramPrompt.ts` — new assistant system prompt, `DELIM`, `consumeTurnStream`; keep `parseDiagramContent`.
- `providers/openai.ts`, `providers/agentRelay.ts` — implement streaming `respond`.
- `schema.ts` — `icon?` on nodes + `IconName`.
- `diagramIcons.ts` (new) — icon SVG registry + dataUrl.
- `layout.ts`, `toExcalidraw.ts` — icon space + icon image/emoji skeleton.
- `animate.ts` — `runMorph` (+ keep `runReveal`, `drawInstant`).
- `history.ts` — `"streaming"` status.
- `App.tsx` — conversational onSend (streaming), selection tracking → focus, morph-vs-reveal routing.
- `components/ChatPanel.tsx` — streaming reply bubble, focus chip, placeholder.

## 10. Out of scope (YAGNI)

Multi-user/multiplayer, saving diagrams beyond localStorage, exporting, editing the graph by direct-manipulation (drag to add edges), voice, per-node chat threads. Brand/tech logos beyond the semantic set (possible later per the icon-style question).
