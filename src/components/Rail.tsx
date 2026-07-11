import { LogoMark, IconNewSketch, IconHistory, IconGear, IconSun, IconMoon } from "./icons";

interface RailProps {
  view: "chat" | "history";
  theme: "light" | "dark";
  onNewSketch: () => void;
  onToggleHistory: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

export function Rail({ view, theme, onNewSketch, onToggleHistory, onToggleTheme, onOpenSettings }: RailProps) {
  return (
    <nav className="rail" aria-label="Primary">
      <div className="rail-logo" title="SketchMind">
        <LogoMark />
      </div>

      <button className="rail-btn" onClick={onNewSketch} title="New sketch" aria-label="New sketch">
        <IconNewSketch />
      </button>
      <button
        className={`rail-btn${view === "history" ? " is-active" : ""}`}
        onClick={onToggleHistory}
        title="Sketch history"
        aria-label="Sketch history"
        aria-pressed={view === "history"}
      >
        <IconHistory />
      </button>

      <div className="rail-spacer" />

      <button
        className="rail-btn"
        onClick={onToggleTheme}
        title={theme === "light" ? "Switch canvas to dark" : "Switch canvas to light"}
        aria-label="Toggle canvas theme"
      >
        {theme === "light" ? <IconMoon /> : <IconSun />}
      </button>
      <button className="rail-btn" onClick={onOpenSettings} title="Settings" aria-label="Settings">
        <IconGear />
      </button>
    </nav>
  );
}
