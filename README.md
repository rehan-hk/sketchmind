# Sketchmind

Type a description, watch the AI draw the diagram live on an Excalidraw canvas —
system architectures, flowcharts, ER diagrams, mind maps, sequence flows.

**Bring your own key.** Sketchmind is a static site with no backend. Your API
key is stored only in your browser's localStorage and sent only to the model
provider (OpenAI by default). No server ever sees it.

> Security note: because this is a static BYOK app, your key is visible to anyone
> with access to this browser profile. Use a key you're comfortable with, and
> revoke it if the machine is shared.

## Develop locally (Agent Relay — no API key)

Development uses **only** your local [Agent Relay](https://github.com/) server —
an OpenAI-compatible API in front of the `claude` CLI. No key, and no request
ever leaves your machine.

    agent-relay serve        # starts the relay on 127.0.0.1:18082
    npm install
    npm run dev

`vite dev` proxies `/relay` → `http://127.0.0.1:18082` (see `vite.config.ts`),
and `src/activeProvider.ts` selects the relay provider whenever
`import.meta.env.DEV` is true — the BYOK OpenAI path only exists in production
builds. Models: `sonnet` (default), `opus`, `haiku`.

## Production (BYOK)

Production builds use the OpenAI provider. Open the app, click **Settings**,
paste your OpenAI API key (from https://platform.openai.com/api-keys), pick a
model, and start drawing. Default model: `gpt-5.5`.

## Build & deploy

    npm run build   # outputs static files to dist/

Deploy `dist/` to any static host (Vercel, Netlify, GitHub Pages). No env vars, no secrets.

## How it works

The model returns a small semantic graph (nodes + edges) as JSON; the app
validates it, lays it out with dagre, converts it to Excalidraw shapes, and
reveals them one by one.

## Swapping the LLM

The app depends on the `DiagramProvider` interface (`src/provider.ts`), never on a
concrete SDK. OpenAI lives in `src/providers/openai.ts`. To use a different model:
add a `src/providers/<name>.ts` that implements `DiagramProvider`, then point
`src/activeProvider.ts` at it — that one line is the only place a provider is named.

## Tech

Vite · React · TypeScript · @excalidraw/excalidraw · openai · @dagrejs/dagre
