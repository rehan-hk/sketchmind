import { DiagramSchema, validateAndRepairSpec, type DiagramSpec } from "../schema";
import { DiagramError, type TurnInput, type TurnResult } from "../provider";

// Shared between all providers: parsing of whatever diagram JSON text the model returns.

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

// ---------------------------------------------------------------------------
// Conversational turns: reply in prose, then optionally DELIM + the full
// updated diagram JSON. Shared by every provider's `respond`.
// ---------------------------------------------------------------------------

export const DELIM = "~~~DIAGRAM~~~";

export const ASSISTANT_SYSTEM_PROMPT = `You are SketchMind, a friendly diagramming partner. You can discuss the current diagram AND edit it.

Reply in plain prose, briefly (1-4 sentences) — this is a chat. THEN, only if the diagram should change, output a line containing exactly ${DELIM} followed by the FULL updated diagram as JSON.

The JSON graph shape:
{"kind":"flowchart"|"architecture"|"er"|"mindmap"|"sequence","direction":"TB"|"LR"(optional),"nodes":[{"id":string,"label":string,"shape":"rect"|"diamond"|"ellipse"(optional),"icon":IconName(optional, architecture nodes)}],"edges":[{"from":nodeId,"to":nodeId,"label":string(optional)}]}

IconName is one of: database, service, api, gateway, queue, cache, storage, cloud, function, load_balancer, cdn, auth, user, browser, mobile, email, analytics, container, external, config.

Rules:
- Answer questions about the diagram WITHOUT emitting ${DELIM} (leave it unchanged).
- When you edit, emit ${DELIM} then the WHOLE graph (not a patch), keeping unchanged nodes' ids stable so they animate in place.
- Keep ids short snake_case and stable across turns. Labels ≤ 6 words. 4-15 nodes.
- For kind "architecture", set an "icon" on each node from the list above.
- If the user has SELECTED nodes (given as focus), scope your answer/edit to them.`;

/** Build the chat messages: system + prior turns + a final user turn carrying the current graph + focus as context. */
export function buildTurnMessages(input: TurnInput): { role: "system" | "user" | "assistant"; content: string }[] {
  const msgs: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: ASSISTANT_SYSTEM_PROMPT },
  ];
  for (const m of input.messages.slice(0, -1)) {
    msgs.push({ role: m.role, content: m.text });
  }
  const last = input.messages[input.messages.length - 1];
  const ctx: string[] = [];
  ctx.push(input.currentSpec ? `Current diagram JSON:\n${JSON.stringify(input.currentSpec)}` : "There is no diagram yet.");
  if (input.focus && input.focus.labels.length) {
    ctx.push(`The user has selected: ${input.focus.labels.join(", ")} (node ids: ${input.focus.nodeIds.join(", ")}). Scope your response to these.`);
  }
  msgs.push({ role: "user", content: `${ctx.join("\n\n")}\n\nUser: ${last?.text ?? ""}` });
  return msgs;
}

/**
 * Consume a stream of content deltas. Everything before DELIM is the reply
 * (forwarded live via onReplyDelta, delimiter never shown); everything after
 * DELIM is parsed as the diagram. Handles DELIM straddling chunk boundaries by
 * withholding a tail guard of DELIM.length-1 chars until it's safe to emit.
 */
export async function consumeTurnStream(
  deltas: AsyncIterable<string>,
  onReplyDelta?: (chunk: string) => void,
): Promise<TurnResult> {
  let full = "";
  let emitted = 0; // chars of the reply already forwarded
  let delimAt = -1;

  const flushReply = (final: boolean) => {
    if (delimAt === -1) delimAt = full.indexOf(DELIM);
    const replyEnd = delimAt === -1 ? (final ? full.length : Math.max(0, full.length - (DELIM.length - 1))) : delimAt;
    if (replyEnd > emitted) {
      onReplyDelta?.(full.slice(emitted, replyEnd));
      emitted = replyEnd;
    }
  };

  for await (const d of deltas) {
    full += d;
    if (delimAt === -1) flushReply(false);
  }
  flushReply(true);

  const reply = (delimAt === -1 ? full : full.slice(0, delimAt)).trim();
  let diagram: TurnResult["diagram"];
  if (delimAt !== -1) {
    const tail = full.slice(delimAt + DELIM.length).trim();
    if (tail) {
      try {
        diagram = parseDiagramContent(tail);
      } catch {
        diagram = null; // keep the reply; drop an unparseable diagram (App surfaces a soft note)
      }
    }
  }
  return { reply, diagram };
}
