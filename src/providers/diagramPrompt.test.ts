import { describe, expect, it } from "vitest";

import { DiagramError } from "../provider";
import {
  DELIM,
  buildTurnMessages,
  consumeTurnStream,
  parseDiagramContent,
} from "./diagramPrompt";

async function* stream(chunks: string[]) {
  for (const chunk of chunks) {
    yield chunk;
  }
}

describe("parseDiagramContent", () => {
  it("extracts fenced JSON and repairs unsafe graph references", () => {
    const result = parseDiagramContent(`
      Here is the updated diagram:
      \`\`\`json
      {
        "kind": "architecture",
        "nodes": [
          {"id": "api", "label": "API", "icon": "gateway"},
          {"id": "api", "label": "Duplicate"},
          {"id": "db", "label": "Database", "icon": "not_real"}
        ],
        "edges": [
          {"from": "api", "to": "db"},
          {"from": "api", "to": "missing"}
        ]
      }
      \`\`\`
    `);

    expect(result.nodes).toEqual([
      { id: "api", label: "API", icon: "gateway" },
      { id: "db", label: "Database", icon: undefined },
    ]);
    expect(result.edges).toEqual([{ from: "api", to: "db" }]);
  });

  it("returns a typed parse error when no diagram JSON exists", () => {
    expect(() => parseDiagramContent("No diagram here")).toThrowError(
      expect.objectContaining<Partial<DiagramError>>({ kind: "parse" }),
    );
  });
});

describe("consumeTurnStream", () => {
  it("keeps a split delimiter out of the streamed reply", async () => {
    const received: string[] = [];
    const diagram = JSON.stringify({
      kind: "flowchart",
      nodes: [{ id: "start", label: "Start" }],
      edges: [],
    });

    const result = await consumeTurnStream(
      stream(["Updated.", "~~~DIA", "GRAM~~~", diagram]),
      (chunk) => received.push(chunk),
    );

    expect(received.join("")).toBe("Updated.");
    expect(result.reply).toBe("Updated.");
    expect(result.diagram?.nodes[0]).toEqual({ id: "start", label: "Start" });
  });

  it("returns prose without inventing a diagram", async () => {
    const result = await consumeTurnStream(stream(["The cache reduces ", "database load."]));

    expect(result).toEqual({
      reply: "The cache reduces database load.",
      diagram: undefined,
    });
  });

  it("preserves the reply and rejects an invalid diagram tail", async () => {
    const result = await consumeTurnStream(stream([`I tried.${DELIM}{not-json}`]));

    expect(result).toEqual({ reply: "I tried.", diagram: null });
  });
});

describe("buildTurnMessages", () => {
  it("adds current-diagram and selection context only to the latest user turn", () => {
    const messages = buildTurnMessages({
      messages: [
        { role: "user", text: "Draw the system" },
        { role: "assistant", text: "Done." },
        { role: "user", text: "Why this node?" },
      ],
      currentSpec: {
        kind: "flowchart",
        nodes: [{ id: "api", label: "API" }],
        edges: [],
      },
      focus: { nodeIds: ["api"], labels: ["API"] },
    });

    expect(messages.map((message) => message.role)).toEqual([
      "system",
      "user",
      "assistant",
      "user",
    ]);
    expect(messages.at(-1)?.content).toContain("Current diagram JSON:");
    expect(messages.at(-1)?.content).toContain("The user has selected: API");
    expect(messages.at(-1)?.content).toContain("User: Why this node?");
  });
});
