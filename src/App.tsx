import { useRef, useState } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { activeProvider } from "./activeProvider";
import { DiagramError } from "./provider";
import { layout } from "./layout";
import { toSkeleton } from "./toExcalidraw";
import { buildRevealPlan, runReveal } from "./animate";
import { getKey, setKey, getModel, setModel } from "./settings";

const ERROR_TEXT: Record<string, string> = {
  auth: "Check your OpenAI API key (open Settings).",
  rate: "Claude is busy — try again in a moment.",
  refusal: "Couldn't draw that — try rephrasing.",
  empty: "Type a description first.",
  parse: "Claude's response wasn't a valid diagram — try again.",
  network: "Couldn't reach OpenAI — check your network and key.",
};

export default function App() {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const [prompt, setPrompt] = useState("");
  const [key, setKeyState] = useState(getKey());
  const [model, setModelState] = useState(getModel(activeProvider.defaultModel));
  const [showSettings, setShowSettings] = useState(!getKey());
  const [status, setStatus] = useState<"idle" | "drawing" | "error">("idle");
  const [error, setError] = useState("");

  async function onDraw() {
    setError("");
    setStatus("drawing");
    try {
      const spec = await activeProvider.generateDiagram(prompt, key, model);
      const positioned = layout(spec);
      const skeleton = toSkeleton(positioned);
      const plan = buildRevealPlan(positioned);
      apiRef.current?.updateScene({ elements: [] });
      if (apiRef.current) {
        const api = apiRef.current;
        await runReveal({ updateScene: (s) => api.updateScene(s) }, skeleton, plan);
      }
      setStatus("idle");
    } catch (err) {
      const kind = err instanceof DiagramError ? err.kind : "network";
      setError(ERROR_TEXT[kind] ?? ERROR_TEXT.network);
      setStatus("error");
      if (kind === "auth") setShowSettings(true);
    }
  }

  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", gap: 8, padding: 8, alignItems: "center", background: "#111827" }}>
        <input
          style={{ flex: 1, padding: "8px 10px" }}
          placeholder="Describe a diagram… (e.g. 'chat app: react → socket server → redis, + postgres')"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onDraw()}
        />
        <button onClick={onDraw} disabled={status === "drawing" || !prompt.trim()}>
          {status === "drawing" ? "Drawing…" : "Draw"}
        </button>
        <button onClick={() => setShowSettings((s) => !s)}>Settings</button>
      </div>

      {error && <div style={{ padding: 8, color: "#fca5a5", background: "#1f2937" }}>{error}</div>}

      {showSettings && (
        <div style={{ padding: 12, background: "#0b0f19", color: "#e5e7eb", display: "grid", gap: 8 }}>
          <label>
            {activeProvider.keyLabel} (stored only in this browser):{" "}
            <input
              type="password"
              value={key}
              onChange={(e) => {
                setKeyState(e.target.value);
                setKey(e.target.value);
              }}
              style={{ width: 320 }}
            />
          </label>
          <label>
            Model:{" "}
            <select
              value={model}
              onChange={(e) => {
                setModelState(e.target.value);
                setModel(e.target.value);
              }}
            >
              {activeProvider.models.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div style={{ flex: 1, position: "relative" }}>
        <Excalidraw excalidrawAPI={(api) => (apiRef.current = api)} />
      </div>
    </div>
  );
}
