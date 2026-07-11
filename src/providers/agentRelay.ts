import { DiagramError, type DiagramProvider } from "../provider";
import type { DiagramSpec } from "../schema";
import { SYSTEM_PROMPT, parseDiagramContent } from "./diagramPrompt";

// Development-only provider. Talks to a local Agent Relay server
// (https://…/agent-relay, an OpenAI-compatible API in front of the `claude`
// CLI) through the Vite dev proxy: /relay → http://127.0.0.1:18082.
// No API key ever leaves the browser because none is needed — the relay uses
// the local CLI's own auth. The proxy only exists in `vite dev`, so this
// provider cannot function in a production build by construction.

const MODELS = ["sonnet", "opus", "haiku"] as const;

export const agentRelayProvider: DiagramProvider = {
  id: "agent-relay",
  name: "Agent Relay (local)",
  keyLabel: "No key needed — local relay",
  requiresKey: false,
  models: MODELS,
  defaultModel: MODELS[0],
  errorText: {
    network: "Couldn't reach Agent Relay — run `agent-relay serve` on port 18082.",
    rate: "Agent Relay is at its concurrency limit — try again in a moment.",
  },

  async generateDiagram(prompt: string, _apiKey: string, model: string): Promise<DiagramSpec> {
    if (!prompt.trim()) throw new DiagramError("empty", "Describe something to draw");

    let res: Response;
    try {
      res = await fetch("/relay/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: prompt.trim() },
          ],
        }),
      });
    } catch {
      throw new DiagramError("network", "Agent Relay is unreachable");
    }

    if (res.status === 429) throw new DiagramError("rate", "Relay concurrency limit");
    if (!res.ok) throw new DiagramError("network", `Relay returned ${res.status}`);

    let body: { choices?: { message?: { content?: string } }[] };
    try {
      body = await res.json();
    } catch {
      throw new DiagramError("parse", "Relay response wasn't JSON");
    }

    const content = body.choices?.[0]?.message?.content;
    if (!content) throw new DiagramError("refusal", "The model didn't return a diagram");

    return parseDiagramContent(content);
  },
};
