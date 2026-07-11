import type { PositionedSpec, NodeShape } from "./schema";

type ExcalidrawShape = "rectangle" | "diamond" | "ellipse";
export type NodeSkeleton = {
  type: ExcalidrawShape;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: { text: string };
};
export type EdgeSkeleton = {
  type: "arrow";
  id: string;
  x: number;
  y: number;
  start: { id: string };
  end: { id: string };
  label?: { text: string };
};
export type Skeleton = NodeSkeleton | EdgeSkeleton;

const SHAPE: Record<NodeShape, ExcalidrawShape> = {
  rect: "rectangle",
  diamond: "diamond",
  ellipse: "ellipse",
};

export function toSkeleton(pos: PositionedSpec): Skeleton[] {
  const nodeById = new Map(pos.nodes.map((n) => [n.id, n]));

  const nodes: Skeleton[] = pos.nodes.map((n) => ({
    type: SHAPE[n.shape],
    id: n.id,
    x: n.x,
    y: n.y,
    width: n.w,
    height: n.h,
    label: { text: n.label },
  }));

  const edges: Skeleton[] = pos.edges.map((e, i) => {
    const src = nodeById.get(e.from)!;
    const arrow: EdgeSkeleton = {
      type: "arrow",
      id: `edge-${i}`,
      x: src.x + src.w / 2,
      y: src.y + src.h,
      start: { id: e.from },
      end: { id: e.to },
    };
    if (e.label) arrow.label = { text: e.label };
    return arrow;
  });

  return [...nodes, ...edges];
}
