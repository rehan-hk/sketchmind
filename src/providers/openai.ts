import OpenAI from "openai";
import { DiagramSchema, validateAndRepairSpec, type DiagramSpec } from "../schema";
import { DiagramError, type DiagramProvider } from "../provider";

const MODELS = ["gpt-5.5", "gpt-5", "gpt-5-mini"] as const;

function mapError(err: unknown): DiagramError {
  const status = (err as { status?: number })?.status;
  if (status === 401 || status === 403) return new DiagramError("auth", "Invalid API key");
  if (status === 429) return new DiagramError("rate", "Rate limited — try again in a moment");
  const message = err instanceof Error ? err.message : String(err);
  return new DiagramError("network", message);
}

const SYSTEM_PROMPT = `You are a diagramming engine. Convert the user's description into a DIAGRAM GRAPH of nodes and edges, returned as JSON.

Return ONLY a JSON object (no prose, no markdown fences) with this exact shape:
{"kind": one of "flowchart"|"architecture"|"er"|"mindmap"|"sequence",
 "direction": "TB" or "LR" (optional),
 "nodes": [{"id": string, "label": string, "shape": "rect"|"diamond"|"ellipse" (optional)}],
 "edges": [{"from": nodeId, "to": nodeId, "label": string (optional)}]}

Rules:
- Choose "kind": flowchart (processes/decisions), architecture (systems/services/data stores), er (entities/relationships), mindmap (central idea + branches), sequence (ordered interactions between actors).
- "nodes": one per distinct component/step/entity/actor. "id" = short unique snake_case slug. "label" = human text, at most 6 words.
- "shape": use "diamond" for decision/branch nodes in flowcharts, "ellipse" for start/end nodes and mindmap leaves, otherwise "rect".
- "edges": connect nodes by id. Add a short "label" only when it clarifies the relationship (e.g. "yes"/"no" on a decision, "reads"/"writes", cardinality like "1..*").
- "direction": "TB" for flowcharts and sequences, "LR" for architecture and mindmaps, unless the description implies otherwise.
- Keep it focused: 4-15 nodes. Do not invent components the description does not imply.

Example — description: "signup flow: user submits form, validate; if invalid show error, else create account and email them"
Example — JSON:
{"kind":"flowchart","direction":"TB","nodes":[{"id":"submit","label":"Submit form","shape":"rect"},{"id":"validate","label":"Valid?","shape":"diamond"},{"id":"error","label":"Show error","shape":"rect"},{"id":"create","label":"Create account","shape":"rect"},{"id":"email","label":"Send welcome email","shape":"rect"}],"edges":[{"from":"submit","to":"validate"},{"from":"validate","to":"error","label":"no"},{"from":"validate","to":"create","label":"yes"},{"from":"create","to":"email"}]}`;

/**
 * OpenAI implementation of DiagramProvider. GPT-5.5 is a reasoning model, so:
 * use max_completion_tokens (not max_tokens), omit temperature (unsupported),
 * and keep reasoning light for a fast "watch it draw" feel. Uses JSON mode +
 * strict client-side Zod validation (no provider-specific schema helper).
 */
export const openaiProvider: DiagramProvider = {
  id: "openai",
  keyLabel: "OpenAI API key",
  models: MODELS,
  defaultModel: MODELS[0],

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

    let raw: unknown;
    try {
      raw = JSON.parse(content);
    } catch {
      throw new DiagramError("parse", "The model's response wasn't valid JSON");
    }

    const result = DiagramSchema.safeParse(raw);
    if (!result.success) {
      throw new DiagramError("parse", "The model's response didn't match the diagram shape");
    }
    return validateAndRepairSpec(result.data);
  },
};
