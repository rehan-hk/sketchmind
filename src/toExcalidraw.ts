import type { PositionedSpec, NodeShape } from "./schema";
import { iconEmoji } from "./diagramIcons";

type ExcalidrawShape = "rectangle" | "diamond" | "ellipse";
export type NodeSkeleton = {
  type: ExcalidrawShape;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: { text: string; fontSize: number };
};
export type EdgeSkeleton = {
  type: "arrow";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  points: [number, number][];
  start: { id: string };
  end: { id: string };
  label?: { text: string; fontSize: number };
};
export type Skeleton = NodeSkeleton | EdgeSkeleton;

const SHAPE: Record<NodeShape, ExcalidrawShape> = {
  rect: "rectangle",
  diamond: "diamond",
  ellipse: "ellipse",
};

export function toSkeleton(pos: PositionedSpec): Skeleton[] {
  const nodeById = new Map(pos.nodes.map((n) => [n.id, n]));

  const nodes: Skeleton[] = pos.nodes.map((n) => {
    const emoji = iconEmoji(n.icon);
    return {
      type: SHAPE[n.shape],
      id: n.id,
      x: n.x,
      y: n.y,
      width: n.w,
      height: n.h,
      label: { text: emoji ? `${emoji}  ${n.label}` : n.label, fontSize: 16 },
    };
  });

  const edges: Skeleton[] = pos.edges.map((e, i) => {
    const src = nodeById.get(e.from)!;
    const dst = nodeById.get(e.to)!;

    // Excalidraw's converter records start/end bindings but does NOT route the
    // arrow between them, so we lay the real geometry ourselves from dagre's
    // routed polyline (which already starts/ends on the node borders).
    const pts =
      e.points && e.points.length >= 2
        ? e.points
        : [
            { x: src.x + src.w / 2, y: src.y + src.h / 2 },
            { x: dst.x + dst.w / 2, y: dst.y + dst.h / 2 },
          ];

    const x0 = pts[0].x;
    const y0 = pts[0].y;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);

    const arrow: EdgeSkeleton = {
      type: "arrow",
      id: `edge-${i}`,
      x: x0,
      y: y0,
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
      points: pts.map((p) => [p.x - x0, p.y - y0]),
      start: { id: e.from },
      end: { id: e.to },
    };
    if (e.label) arrow.label = { text: e.label, fontSize: 12 };
    return arrow;
  });

  return [...nodes, ...edges];
}
