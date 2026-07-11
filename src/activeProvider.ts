import type { DiagramProvider } from "./provider";
import { openaiProvider } from "./providers/openai";

// Composition root: the ONE place that names a concrete provider.
// Swap this line (or make it conditional) to change the LLM behind the app.
export const activeProvider: DiagramProvider = openaiProvider;
