import OpenAI from "openai";
import type { DiagramSpec } from "../schema";
import { DiagramError, type DiagramProvider, type TurnInput, type TurnResult } from "../provider";
import { SYSTEM_PROMPT, parseDiagramContent, buildTurnMessages, consumeTurnStream } from "./diagramPrompt";

const MODELS = ["gpt-5.5", "gpt-5", "gpt-5-mini"] as const;

function mapError(err: unknown): DiagramError {
  const status = (err as { status?: number })?.status;
  if (status === 401 || status === 403) return new DiagramError("auth", "Invalid API key");
  if (status === 429) return new DiagramError("rate", "Rate limited — try again in a moment");
  const message = err instanceof Error ? err.message : String(err);
  return new DiagramError("network", message);
}

/**
 * OpenAI implementation of DiagramProvider. GPT-5.5 is a reasoning model, so:
 * use max_completion_tokens (not max_tokens), omit temperature (unsupported),
 * and keep reasoning light for a fast "watch it draw" feel. Uses JSON mode +
 * strict client-side Zod validation (no provider-specific schema helper).
 */
export const openaiProvider: DiagramProvider = {
  id: "openai",
  name: "OpenAI",
  keyLabel: "OpenAI API key",
  requiresKey: true,
  models: MODELS,
  defaultModel: MODELS[0],
  errorText: {
    auth: "Check your OpenAI API key (open Settings).",
    network: "Couldn't reach OpenAI — check your network and key.",
  },

  async generateDiagram(prompt: string, apiKey: string, model: string): Promise<DiagramSpec> {
    if (!prompt.trim()) throw new DiagramError("empty", "Describe something to draw");
    if (!apiKey.trim()) throw new DiagramError("auth", "Add your OpenAI API key");

    const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true });

    let completion;
    try {
      completion = await client.chat.completions.create({
        model,
        max_completion_tokens: 8000,
        reasoning_effort: "low",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt.trim() },
        ],
      });
    } catch (err) {
      throw mapError(err);
    }

    const content = completion.choices[0]?.message?.content;
    if (!content) throw new DiagramError("refusal", "The model didn't return a diagram");

    return parseDiagramContent(content);
  },

  async respond(
    input: TurnInput,
    apiKey: string,
    model: string,
    onReplyDelta?: (chunk: string) => void,
  ): Promise<TurnResult> {
    if (!apiKey.trim()) throw new DiagramError("auth", "Add your OpenAI API key");
    const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true });

    async function* deltas() {
      let stream: Awaited<ReturnType<typeof client.chat.completions.create>>;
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
      for await (const chunk of stream) {
        const c = chunk.choices[0]?.delta?.content;
        if (c) yield c;
      }
    }

    const result = await consumeTurnStream(deltas(), onReplyDelta);
    if (!result.reply && !result.diagram) throw new DiagramError("refusal", "The model returned nothing");
    return result;
  },
};
