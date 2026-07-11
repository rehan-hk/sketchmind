import type { DiagramSpec } from "./schema";

// ---------------------------------------------------------------------------
// The provider abstraction. The UI and the render pipeline depend ONLY on this
// file — never on a concrete LLM SDK. To add or swap a provider, implement
// DiagramProvider in src/providers/<name>.ts and bind it in src/activeProvider.ts.
// ---------------------------------------------------------------------------

export type DiagramErrorKind = "auth" | "rate" | "refusal" | "empty" | "parse" | "network";

export interface Focus {
  nodeIds: string[];
  labels: string[];
}
export interface TurnInput {
  messages: { role: "user" | "assistant"; text: string }[]; // oldest → newest, excluding system
  currentSpec: DiagramSpec | null;
  focus?: Focus;
}
export interface TurnResult {
  reply: string;
  diagram?: DiagramSpec | null; // present only when the diagram should change
}

/** Typed error every provider throws so the UI can render one friendly message per kind. */
export class DiagramError extends Error {
  kind: DiagramErrorKind;
  constructor(kind: DiagramErrorKind, message?: string) {
    super(message ?? kind);
    this.kind = kind;
    this.name = "DiagramError";
  }
}

/** The contract every LLM diagram provider implements. */
export interface DiagramProvider {
  /** stable id, e.g. "openai" */
  readonly id: string;
  /** human name shown in the UI, e.g. "OpenAI" or "Agent Relay (local)" */
  readonly name: string;
  /** human label for the key input, e.g. "OpenAI API key" */
  readonly keyLabel: string;
  /** false for local/proxied providers that need no BYOK key (key input hidden) */
  readonly requiresKey: boolean;
  /** model ids offered in the dropdown */
  readonly models: readonly string[];
  /** the model selected by default */
  readonly defaultModel: string;
  /** provider-specific overrides for the per-kind error messages shown in chat */
  readonly errorText?: Partial<Record<DiagramErrorKind, string>>;
  /** turn a description into a diagram graph, or throw DiagramError */
  generateDiagram(prompt: string, apiKey: string, model: string): Promise<DiagramSpec>;
  /** Conversational turn: streams the reply via onReplyDelta, returns reply + optional new diagram. */
  respond(
    input: TurnInput,
    apiKey: string,
    model: string,
    onReplyDelta?: (chunk: string) => void,
  ): Promise<TurnResult>;
}
