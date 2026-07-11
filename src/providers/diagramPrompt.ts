import { DiagramSchema, validateAndRepairSpec, type DiagramSpec } from "../schema";
import { DiagramError } from "../provider";

// Shared between all providers: the instruction that turns a description into a
// diagram graph, and the parsing of whatever text the model returns.

export const SYSTEM_PROMPT = `You are a diagramming engine. Convert the user's description into a DIAGRAM GRAPH of nodes and edges, returned as JSON.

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
 * Parse the model's text into a validated DiagramSpec. Tolerates markdown
 * fences (\`\`\`json … \`\`\`) and stray prose around the JSON object — some
 * backends (e.g. Agent Relay → claude CLI) ignore response_format.
 */
export function parseDiagramContent(content: string): DiagramSpec {
  let text = content.trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) text = fenced[1].trim();
  if (!text.startsWith("{")) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end <= start) {
      throw new DiagramError("parse", "The model's response contained no JSON object");
    }
    text = text.slice(start, end + 1);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DiagramError("parse", "The model's response wasn't valid JSON");
  }

  const result = DiagramSchema.safeParse(raw);
  if (!result.success) {
    throw new DiagramError("parse", "The model's response didn't match the diagram shape");
  }
  return validateAndRepairSpec(result.data);
}
