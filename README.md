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
