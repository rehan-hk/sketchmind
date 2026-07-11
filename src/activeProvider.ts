import type { DiagramProvider } from "./provider";
import { openaiProvider } from "./providers/openai";
import { agentRelayProvider } from "./providers/agentRelay";

// Composition root: the ONE place that names a concrete provider.
//
// Development uses ONLY the local Agent Relay (via the Vite dev proxy) — no
// keys, no external traffic. Production builds use the BYOK OpenAI provider.
export const activeProvider: DiagramProvider = import.meta.env.DEV
  ? agentRelayProvider
  : openaiProvider;
