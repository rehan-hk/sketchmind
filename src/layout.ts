import dagre from "@dagrejs/dagre";
import type { DiagramSpec, PositionedSpec, PositionedNode, NodeShape } from "./schema";

// Excalidraw measures labels before its hand-drawn font finishes loading, so
// rendered text can come out wider than measured — size boxes off a generous
// ~11px/char so labels never clip. Diamonds and ellipses get extra room
// because text must fit their inscribed area, not the bounding box. Icon nodes
// get a bit more width for the emoji + spacing prefixed onto the label.
function nodeSize(label: string, shape: NodeShape, hasIcon: boolean): { w: number; h: number } {
  const base = Math.min(400, Math.max(150, label.length * 11 + 70)) + (hasIcon ? 20 : 0);
  if (shape === "diamond") return { w: Math.round(base * 1.5), h: 96 };
  if (shape === "ellipse") return { w: Math.round(base * 1.25), h: 76 };
  return { w: Math.round(base), h: 64 };
}

function defaultDirection(kind: DiagramSpec["kind"]): "TB" | "LR" {
  return kind === "architecture" || kind === "mindmap" ? "LR" : "TB";
}

export function layout(spec: DiagramSpec): PositionedSpec {
  const direction = spec.direction ?? defaultDirection(spec.kind);

  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: direction, nodesep: 60, ranksep: 90, marginx: 40, marginy: 40 });
  g.setDefaultEdgeLabel(() => ({}));

  const sizes = new Map(
    spec.nodes.map((n) => [n.id, nodeSize(n.label, (n.shape ?? "rect") as NodeShape, !!n.icon)]),
  );

  for (const n of spec.nodes) {
    const s = sizes.get(n.id)!;
    g.setNode(n.id, { width: s.w, height: s.h });
  }
  for (const e of spec.edges) {
    if (g.hasNode(e.from) && g.hasNode(e.to)) g.setEdge(e.from, e.to);
  }

  dagre.layout(g);

  const nodes: PositionedNode[] = spec.nodes.map((n) => {
    const d = g.node(n.id); // dagre gives CENTER x/y
    const s = sizes.get(n.id)!;
    return {
      id: n.id,
      label: n.label,
      shape: (n.shape ?? "rect") as NodeShape,
      icon: n.icon,
      x: d.x - s.w / 2, // convert to top-left for Excalidraw
      y: d.y - s.h / 2,
      w: s.w,
      h: s.h,
    };
  });

  const edges = spec.edges.map((e) => {
    const routed = g.hasEdge(e.from, e.to) ? g.edge(e.from, e.to)?.points : undefined;
    return { ...e, points: routed?.map((p: { x: number; y: number }) => ({ x: p.x, y: p.y })) };
  });

  return { kind: spec.kind, direction, nodes, edges };
}
