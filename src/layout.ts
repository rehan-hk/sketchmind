import dagre from "@dagrejs/dagre";
import type { DiagramSpec, PositionedSpec, PositionedNode, NodeShape } from "./schema";

const HEIGHT = 64;

function nodeWidth(label: string): number {
  return Math.min(320, Math.max(120, label.length * 9 + 40));
}

function defaultDirection(kind: DiagramSpec["kind"]): "TB" | "LR" {
  return kind === "architecture" || kind === "mindmap" ? "LR" : "TB";
}

export function layout(spec: DiagramSpec): PositionedSpec {
  const direction = spec.direction ?? defaultDirection(spec.kind);

  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: direction, nodesep: 60, ranksep: 90, marginx: 40, marginy: 40 });
  g.setDefaultEdgeLabel(() => ({}));

  for (const n of spec.nodes) {
    g.setNode(n.id, { width: nodeWidth(n.label), height: HEIGHT });
  }
  for (const e of spec.edges) {
    if (g.hasNode(e.from) && g.hasNode(e.to)) g.setEdge(e.from, e.to);
  }

  dagre.layout(g);

  const nodes: PositionedNode[] = spec.nodes.map((n) => {
    const d = g.node(n.id); // dagre gives CENTER x/y
    const w = nodeWidth(n.label);
    return {
      id: n.id,
      label: n.label,
      shape: (n.shape ?? "rect") as NodeShape,
      x: d.x - w / 2, // convert to top-left for Excalidraw
      y: d.y - HEIGHT / 2,
      w,
      h: HEIGHT,
    };
  });

  return { kind: spec.kind, direction, nodes, edges: spec.edges };
}
