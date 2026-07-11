import { z } from "zod";

export type DiagramKind = "flowchart" | "architecture" | "er" | "mindmap" | "sequence";
export type NodeShape = "rect" | "diamond" | "ellipse";
export type IconName =
  | "database"
  | "service"
  | "api"
  | "gateway"
  | "queue"
  | "cache"
  | "storage"
  | "cloud"
  | "function"
  | "load_balancer"
  | "cdn"
  | "auth"
  | "user"
  | "browser"
  | "mobile"
  | "email"
  | "analytics"
  | "container"
  | "external"
  | "config";

export const DiagramSchema = z.object({
  kind: z.enum(["flowchart", "architecture", "er", "mindmap", "sequence"]),
  direction: z.enum(["TB", "LR"]).optional(),
  nodes: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        group: z.string().optional(),
        shape: z.enum(["rect", "diamond", "ellipse"]).optional(),
        // a bad icon name isn't a bad diagram — degrade to no icon instead of
        // failing the whole parse (and discarding the user's edit) over cosmetics
        icon: z
          .enum([
            "database",
            "service",
            "api",
            "gateway",
            "queue",
            "cache",
            "storage",
            "cloud",
            "function",
            "load_balancer",
            "cdn",
            "auth",
            "user",
            "browser",
            "mobile",
            "email",
            "analytics",
            "container",
            "external",
            "config",
          ])
          .optional()
          .catch(undefined),
      }),
    )
    .min(1),
  edges: z.array(
    z.object({ from: z.string(), to: z.string(), label: z.string().optional() }),
  ),
});

export type DiagramSpec = z.infer<typeof DiagramSchema>;

export interface PositionedNode {
  id: string;
  label: string;
  shape: NodeShape;
  icon?: IconName;
  x: number; // top-left
  y: number; // top-left
  w: number;
  h: number;
}

export interface PositionedSpec {
  kind: DiagramKind;
  direction: "TB" | "LR";
  nodes: PositionedNode[];
  /** points = dagre's routed polyline (absolute coords, node-border to node-border) */
  edges: { from: string; to: string; label?: string; points?: { x: number; y: number }[] }[];
}

export function validateAndRepairSpec(raw: DiagramSpec): DiagramSpec {
  const seen = new Set<string>();
  const nodes = raw.nodes.filter((n) => {
    if (seen.has(n.id)) return false;
    seen.add(n.id);
    return true;
  });
  const ids = new Set(nodes.map((n) => n.id));
  const edges = raw.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  return { ...raw, nodes, edges };
}
