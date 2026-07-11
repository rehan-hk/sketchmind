import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { DiagramSchema, validateAndRepairSpec, type DiagramSpec } from "./schema";

export type DiagramErrorKind = "auth" | "rate" | "refusal" | "empty" | "parse" | "network";

export class DiagramError extends Error {
  kind: DiagramErrorKind;
  constructor(kind: DiagramErrorKind, message?: string) {
    super(message ?? kind);
    this.kind = kind;
    this.name = "DiagramError";
  }
}

export function mapError(err: unknown): DiagramError {
  const status = (err as { status?: number })?.status;
  if (status === 401 || status === 403) return new DiagramError("auth", "Invalid API key");
  if (status === 429 || status === 529) return new DiagramError("rate", "Claude is busy");
  const message = err instanceof Error ? err.message : String(err);
  return new DiagramError("network", message);
}

export const SYSTEM_PROMPT = `You are a diagramming engine. Convert the user's description into a DIAGRAM GRAPH of nodes and edges.

Rules:
- Choose "kind": flowchart (processes/decisions), architecture (systems/services/data stores), er (entities/relationships), mindmap (central idea + branches), sequence (ordered interactions between actors).
- "nodes": one per distinct component/step/entity/actor. "id" = short unique snake_case slug. "label" = human text, at most 6 words.
- "shape": use "diamond" for decision/branch nodes in flowcharts, "ellipse" for start/end nodes and mindmap leaves, otherwise "rect".
- "edges": connect nodes by id. Add a short "label" only when it clarifies the relationship (e.g. "yes"/"no" on a decision, "reads"/"writes", cardinality like "1..*").
- "direction": "TB" for flowcharts and sequences, "LR" for architecture and mindmaps, unless the description implies otherwise.
- Keep it focused: 4-15 nodes. Do not invent components the description does not imply.

Example — description: "signup flow: user submits form, validate; if invalid show error, else create account and email them"
Example — graph:
{"kind":"flowchart","direction":"TB","nodes":[{"id":"submit","label":"Submit form","shape":"rect"},{"id":"validate","label":"Valid?","shape":"diamond"},{"id":"error","label":"Show error","shape":"rect"},{"id":"create","label":"Create account","shape":"rect"},{"id":"email","label":"Send welcome email","shape":"rect"}],"edges":[{"from":"submit","to":"validate"},{"from":"validate","to":"error","label":"no"},{"from":"validate","to":"create","label":"yes"},{"from":"create","to":"email"}]}

Return only the graph.`;

export async function generateDiagram(
  prompt: string,
  apiKey: string,
  model: string = "claude-opus-4-8",
): Promise<DiagramSpec> {
  if (!prompt.trim()) throw new DiagramError("empty", "Describe something to draw");
  if (!apiKey.trim()) throw new DiagramError("auth", "Add your Claude API key");

  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  let response;
  try {
    response = await client.messages.parse({
      model,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: prompt.trim() }],
      output_config: { format: zodOutputFormat(DiagramSchema) },
    });
  } catch (err) {
    throw mapError(err);
  }

  if (!response.parsed_output) {
    throw new DiagramError("refusal", "Claude couldn't turn that into a diagram");
  }
  return validateAndRepairSpec(response.parsed_output);
}
