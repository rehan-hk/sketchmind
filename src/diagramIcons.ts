import type { IconName } from "./schema";

// One widely-supported emoji per architecture icon — prefixed onto node
// labels in toExcalidraw.ts rather than rendered as image elements.
export const ICON_EMOJI: Record<IconName, string> = {
  database: "🗄️",
  service: "⚙️",
  api: "🔌",
  gateway: "🚪",
  queue: "📨",
  cache: "⚡",
  storage: "📦",
  cloud: "☁️",
  function: "🧩",
  load_balancer: "⚖️",
  cdn: "🌐",
  auth: "🔐",
  user: "👤",
  browser: "🖥️",
  mobile: "📱",
  email: "✉️",
  analytics: "📊",
  container: "🧱",
  external: "🔗",
  config: "🔧",
};

/** Returns the emoji for a known IconName, or null (tolerates unknown values from the model). */
export function iconEmoji(name?: string): string | null {
  if (!name || !(name in ICON_EMOJI)) return null;
  return ICON_EMOJI[name as IconName];
}
