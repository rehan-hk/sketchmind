import { DiagramError, type DiagramProvider, type TurnInput, type TurnResult } from "../provider";
import type { DiagramSpec } from "../schema";
import { SYSTEM_PROMPT, parseDiagramContent, buildTurnMessages, consumeTurnStream } from "./diagramPrompt";

/**
 * Read an OpenAI-compatible SSE response body, yielding each chunk's content
 * delta as it arrives. Stops on the `[DONE]` sentinel.
 */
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

  async respond(
    input: TurnInput,
    _apiKey: string,
    model: string,
    onReplyDelta?: (chunk: string) => void,
  ): Promise<TurnResult> {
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
};
