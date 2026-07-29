# SketchMind

**Conversational AI diagramming on an Excalidraw canvas.** Describe a system, flow, or data model — watch it get sketched stroke by stroke — then keep talking: ask questions about the diagram, or tell it what to change and watch the nodes glide into place.

![SketchMind — chat on the left, live Excalidraw canvas on the right](docs/screenshot.png)

## What it does

- **Draw from words** — "microservices: gateway → orders, payments, inventory; Kafka between them" becomes a laid-out, hand-drawn-style diagram (flowcharts, architectures, ER models, mind maps, sequences), revealed node by node.
- **Discuss the open diagram** — ask "why is the cache in front of postgres?" and the answer streams into the chat; the canvas stays put.
- **Edit by chatting** — "add a rate limiter before the auth check" morphs the existing drawing: kept nodes tween to their new positions, removed ones fade, new ones sketch in.
- **Point at what you mean** — select nodes on the canvas and the conversation scopes to them ("Ask about Auth Check…").
- **Architecture icons** — architecture nodes get semantic glyphs (🗄️ database, ⚡ cache, 🚪 gateway, …).
- **Everything is a real Excalidraw scene** — drag, restyle, export; the AI's output is your starting point, not a dead image.
- **Sketch history** — every conversation and its diagram persists locally; reopen any sketch instantly.

**Bring your own key.** SketchMind is a static site with no backend. Your API key lives only in your browser's localStorage and requests go straight from your browser to the model provider. No server ever sees it.

> Security note: because this is a static BYOK app, your key is visible to anyone with access to this browser profile. Use a key you're comfortable with, and revoke it if the machine is shared.

## Quick start

    npm install
    npm run dev

Open the app, click **Settings**, add your OpenAI API key (from https://platform.openai.com/api-keys), pick a model, and start sketching. Default model: `gpt-5.5`.

### Keyless local development (optional)

If you have [Agent Relay](https://github.com/) (an OpenAI-compatible server in front of the `claude` CLI) installed, `npm run dev` routes all model calls through it automatically — no API key, nothing leaves your machine:

    agent-relay serve        # 127.0.0.1:18082

`vite dev` proxies `/relay` there (see `vite.config.ts`), and `src/activeProvider.ts` selects the relay provider whenever `import.meta.env.DEV` is true. Models: `sonnet` (default), `opus`, `haiku`. Production builds always use the BYOK provider.

## How it works

Each chat turn streams back **prose, then optionally a diagram**: the model replies in plain text and — only when the diagram should change — appends a `~~~DIAGRAM~~~` delimiter followed by the full updated graph as JSON (`{kind, direction, nodes[], edges[]}`). The app:

1. validates and repairs the graph (zod; duplicate nodes and dangling edges are repaired, unknown icons degrade instead of failing),
2. lays it out with dagre and maps it to Excalidraw elements with **stable ids** (a node's element id is its graph id),
3. first draw → staged reveal, node by node; edits → **morph**: kept ids tween, removed fade, added stage in,
4. selection on the canvas maps back to graph nodes and travels with the next turn as focus.

Build & deploy:

    npm run build   # static files in dist/ — deploy anywhere, no env vars, no secrets

## Project status

SketchMind is an early public project, not a production service. The deterministic
diagram boundary is tested: model output is validated, duplicate nodes and
dangling edges are repaired, unknown icons degrade safely, and streamed
delimiters are kept out of chat output.

Current release work is focused on:

- expanding regression coverage around state preservation and diagram edits;
- reducing the initial client bundle;
- tracking unresolved advisories in Excalidraw's transitive Mermaid dependencies;
- validating keyboard, screen-reader, and mobile behavior.

## Swapping the LLM

The UI depends only on the `DiagramProvider` interface (`src/provider.ts`) — never on a concrete SDK. To add a provider, implement `respond()` in `src/providers/<name>.ts` (the shared helpers in `src/providers/diagramPrompt.ts` handle the prompt, stream splitting, and parsing) and point `src/activeProvider.ts` at it — that one line is the only place a provider is named.

## Tech

Vite · React · TypeScript · @excalidraw/excalidraw · @dagrejs/dagre · zod · openai

Design docs for the build live in `docs/superpowers/` (specs and implementation plans).

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before proposing a change. Report
security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
