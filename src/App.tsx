import { useEffect, useRef, useState } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { activeProvider } from "./activeProvider";
import { DiagramError, type DiagramErrorKind, type Focus, type TurnInput } from "./provider";
import type { DiagramSpec } from "./schema";
import { layout } from "./layout";
import { toSkeleton } from "./toExcalidraw";
import { buildRevealPlan, runReveal, runMorph, drawInstant } from "./animate";
import { getKey, setKey, getModel, setModel, getTheme, setTheme } from "./settings";
import { loadSketches, saveSketches, newId, sketchTitle, type Sketch, type ChatMessage } from "./history";
import { Rail } from "./components/Rail";
import { ChatPanel, type PlotProgress } from "./components/ChatPanel";
import { SettingsDialog } from "./components/SettingsDialog";

const DEFAULT_ERROR: Record<DiagramErrorKind, string> = {
  auth: "API key problem — open Settings.",
  rate: "The model is busy — try again in a moment.",
  refusal: "Couldn't draw that — try rephrasing.",
  empty: "Type a description first.",
  parse: "The response wasn't a valid diagram — try again.",
  network: "Network problem — couldn't reach the model.",
};

/** prior turns sent to the model per request — the full graph travels separately, so a short window suffices */
const MAX_TURN_MESSAGES = 12;

const KIND_LABEL: Record<string, string> = {
  flowchart: "Flowchart",
  architecture: "Architecture",
  er: "ER diagram",
  mindmap: "Mind map",
  sequence: "Sequence",
};

/** a reload can leave a message stuck mid-plot — settle it on load */
function settle(sketches: Sketch[]): Sketch[] {
  return sketches.map((s) => ({
    ...s,
    messages: s.messages.map((m) =>
      m.status === "thinking" || m.status === "streaming" || m.status === "plotting"
        ? { ...m, status: "error" as const, text: "Interrupted — send it again." }
        : m,
    ),
  }));
}

/**
 * Resolves selected canvas element ids to the diagram nodes they belong to.
 * A shape's element id equals its spec node id. Excalidraw normally resolves
 * a label click to its container before recording the selection, so `ids`
 * usually already contains node ids directly — but box-selection can still
 * surface a label's own (distinct) id, so unresolved ids get a second pass
 * against the scene's `containerId` links. Arrows and edge labels never match
 * either path and are silently dropped.
 */
function selectionToFocus(
  ids: string[],
  spec: DiagramSpec | null,
  elements: readonly { id: string; containerId?: string | null }[],
): Focus | null {
  if (!spec || ids.length === 0) return null;
  const byId = new Map(spec.nodes.map((n) => [n.id, n.label]));
  const containerOf = new Map(
    elements.filter((el) => el.containerId).map((el) => [el.id, el.containerId as string]),
  );

  const nodeIds: string[] = [];
  const labels: string[] = [];
  for (const raw of ids) {
    const nodeId = byId.has(raw) ? raw : containerOf.get(raw);
    if (nodeId && byId.has(nodeId) && !nodeIds.includes(nodeId)) {
      nodeIds.push(nodeId);
      labels.push(byId.get(nodeId)!);
    }
  }
  return nodeIds.length ? { nodeIds, labels } : null;
}

export default function App() {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const [sketches, setSketches] = useState<Sketch[]>(() => settle(loadSketches()));
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem("sm_active"));
  const [view, setView] = useState<"chat" | "history">("chat");
  const [theme, setThemeState] = useState<"light" | "dark">(getTheme());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<PlotProgress | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [apiKey, setApiKeyState] = useState(() => getKey(activeProvider.id));
  const [model, setModelState] = useState(() =>
    getModel(activeProvider.id, activeProvider.models, activeProvider.defaultModel),
  );
  const [focus, setFocus] = useState<Focus | null>(null);
  const lastSel = useRef<string>("");
  // the canvas belongs to whichever sketch is open NOW — a background turn
  // (user navigated away mid-stream) must still patch its own sketch's
  // message/spec, but must not touch the canvas that's showing another sketch
  const activeIdRef = useRef<string | null>(activeId);

  const active = sketches.find((s) => s.id === activeId) ?? null;

  // sketches update on every streamed token — debounce the save so we don't
  // JSON.stringify + localStorage.setItem the whole history on every chunk
  const sketchesRef = useRef(sketches);
  useEffect(() => {
    sketchesRef.current = sketches;
    const t = setTimeout(() => saveSketches(sketches), 250);
    return () => clearTimeout(t);
  }, [sketches]);
  // the debounce window means closing the tab could drop the last write — flush on pagehide
  useEffect(() => {
    const flush = () => saveSketches(sketchesRef.current);
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);
  useEffect(() => {
    if (activeId) localStorage.setItem("sm_active", activeId);
    else localStorage.removeItem("sm_active");
    activeIdRef.current = activeId;
  }, [activeId]);

  async function drawSpec(spec: DiagramSpec | null) {
    const api = apiRef.current;
    if (!api) return;
    if (!spec) {
      api.updateScene({ elements: [] });
      return;
    }
    await drawInstant({ updateScene: (s) => api.updateScene(s) }, toSkeleton(layout(spec)));
    fitView();
  }

  function fitView() {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (apiRef.current as any)?.scrollToContent(undefined, { fitToContent: true, animate: true });
    } catch {
      // fitting the view is cosmetic — never fatal
    }
  }

  function handleApiReady(api: ExcalidrawImperativeAPI) {
    apiRef.current = api;
    const restored = sketches.find((s) => s.id === activeId);
    // Excalidraw finishes loading its (empty) initial scene asynchronously
    // after handing us the API — drawing immediately gets clobbered by it.
    if (restored?.spec) setTimeout(() => void drawSpec(restored.spec), 120);
  }

  function onCanvasChange(_els: unknown, appState: { selectedElementIds?: Record<string, boolean> }) {
    const ids = Object.keys(appState.selectedElementIds ?? {})
      .filter((k) => appState.selectedElementIds![k])
      .sort();
    const key = ids.join(",");
    if (key === lastSel.current) return; // gate before any mapping work — onChange fires constantly
    lastSel.current = key;
    if (ids.length === 0) {
      setFocus(null);
      return;
    }
    const elements = apiRef.current?.getSceneElements() ?? [];
    setFocus(selectionToFocus(ids, active?.spec ?? null, elements));
  }

  function onClearFocus() {
    setFocus(null);
    lastSel.current = "";
    try {
      apiRef.current?.updateScene({ appState: { selectedElementIds: {} } });
    } catch {
      // deselecting is cosmetic — never fatal
    }
  }

  function patchMessage(
    sketchId: string,
    msgId: string,
    patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>),
  ) {
    setSketches((prev) =>
      prev.map((s) =>
        s.id === sketchId
          ? {
              ...s,
              updatedAt: Date.now(),
              messages: s.messages.map((m) =>
                m.id === msgId ? { ...m, ...(typeof patch === "function" ? patch(m) : patch) } : m,
              ),
            }
          : s,
      ),
    );
  }

  async function onSend(prompt: string) {
    const started = performance.now();
    const userMsg: ChatMessage = { id: newId(), role: "user", text: prompt };
    const botMsg: ChatMessage = { id: newId(), role: "assistant", text: "", status: "thinking" };
    const existingSketch = sketches.find((s) => s.id === activeId) ?? null;

    let sketchId = activeId;
    if (sketchId && existingSketch) {
      setSketches((prev) =>
        prev.map((s) =>
          s.id === sketchId ? { ...s, updatedAt: Date.now(), messages: [...s.messages, userMsg, botMsg] } : s,
        ),
      );
    } else {
      sketchId = newId();
      const now = Date.now();
      const sketch: Sketch = {
        id: sketchId,
        title: sketchTitle(prompt),
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, botMsg],
        spec: null,
      };
      setSketches((prev) => [sketch, ...prev]);
      setActiveId(sketchId);
    }
    setView("chat");
    setBusy(true);
    setProgress(null);

    // error notes aren't things the assistant said — keep them out of the
    // model's view, and window the history so long sketches don't balloon
    const priorMessages = (existingSketch?.messages ?? [])
      .filter((m) => m.status !== "error" && m.text)
      .slice(-MAX_TURN_MESSAGES)
      .map((m) => ({ role: m.role, text: m.text }));
    const input: TurnInput = {
      messages: [...priorMessages, { role: "user", text: prompt }],
      currentSpec: existingSketch?.spec ?? null,
      focus: focus ?? undefined,
    };

    try {
      const result = await activeProvider.respond(input, apiKey, model, (chunk) => {
        patchMessage(sketchId, botMsg.id, (m) => ({ status: "streaming", text: (m.text ?? "") + chunk }));
      });

      const diagram = result.diagram;
      if (diagram) {
        const positioned = layout(diagram);
        const prevSpec = existingSketch?.spec ?? null;

        patchMessage(sketchId, botMsg.id, { status: "plotting" });
        // the canvas belongs to whichever sketch is open NOW — if the user
        // navigated to a different sketch while this turn was streaming, only
        // that other sketch's data/spec should update below, never the canvas
        if (activeIdRef.current === sketchId) {
          const api = apiRef.current;
          if (api) {
            const excalidrawApi = {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              updateScene: (s: { elements: any[] }) => api.updateScene(s),
              getSceneElements: () => api.getSceneElements(),
            };
            if (prevSpec) {
              // editing an existing diagram — glide kept nodes to their new spot
              // instead of clearing the canvas and replaying the whole reveal
              await runMorph(excalidrawApi, layout(prevSpec), positioned);
            } else {
              const skeleton = toSkeleton(positioned);
              const plan = buildRevealPlan(positioned);
              api.updateScene({ elements: [] });
              await runReveal(excalidrawApi, skeleton, plan, {
                onStep: (done, total) => setProgress({ done, total }),
              });
            }
            fitView();
          }
        }

        patchMessage(sketchId, botMsg.id, {
          status: "done",
          text: result.reply,
          meta: {
            kind: diagram.kind,
            nodes: diagram.nodes.length,
            edges: diagram.edges.length,
            ms: Math.round(performance.now() - started),
          },
        });
        setSketches((prev) => prev.map((s) => (s.id === sketchId ? { ...s, spec: diagram } : s)));
      } else if (diagram === null) {
        // the model emitted a diagram tail but it didn't parse — keep the reply, note the miss
        patchMessage(sketchId, botMsg.id, {
          status: "done",
          text: `${result.reply}${result.reply ? "\n\n" : ""}(The diagram update couldn't be parsed — the canvas is unchanged.)`,
        });
      } else {
        patchMessage(sketchId, botMsg.id, { status: "done", text: result.reply });
      }
    } catch (err) {
      const kind = err instanceof DiagramError ? err.kind : "network";
      const text = activeProvider.errorText?.[kind] ?? DEFAULT_ERROR[kind];
      patchMessage(sketchId, botMsg.id, (m) => ({ status: "error", text: m.text ? `${m.text}\n\n${text}` : text }));
      if (kind === "auth") setShowSettings(true);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  function onNewSketch() {
    setActiveId(null);
    setView("chat");
    apiRef.current?.updateScene({ elements: [] });
  }

  function onOpenSketch(id: string) {
    const sketch = sketches.find((s) => s.id === id);
    setActiveId(id);
    setView("chat");
    void drawSpec(sketch?.spec ?? null);
  }

  function onDeleteSketch(id: string) {
    setSketches((prev) => prev.filter((s) => s.id !== id));
    if (activeId === id) {
      setActiveId(null);
      apiRef.current?.updateScene({ elements: [] });
    }
  }

  const sorted = [...sketches].sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <div className="shell">
      <Rail
        view={view}
        theme={theme}
        onNewSketch={onNewSketch}
        onToggleHistory={() => setView((v) => (v === "history" ? "chat" : "history"))}
        onToggleTheme={() => {
          const next = theme === "light" ? "dark" : "light";
          setThemeState(next);
          setTheme(next);
        }}
        onOpenSettings={() => setShowSettings(true)}
      />

      <ChatPanel
        view={view}
        sketches={sorted}
        active={active}
        busy={busy}
        progress={progress}
        providerName={activeProvider.name}
        isLocal={!activeProvider.requiresKey}
        focus={focus}
        onSend={onSend}
        onOpenSketch={onOpenSketch}
        onDeleteSketch={onDeleteSketch}
        onBackToChat={() => setView("chat")}
        onClearFocus={onClearFocus}
      />

      <main className="stage" aria-label="Canvas">
        <header className="stage-head">
          <div className="stage-title">
            <span className="stage-name">{active ? active.title : "New sketch"}</span>
            {active?.spec && (
              <>
                <span className="kind-badge">{KIND_LABEL[active.spec.kind] ?? active.spec.kind}</span>
                <span className="mono stage-stats">
                  {active.spec.nodes.length} nodes · {active.spec.edges.length} edges
                </span>
              </>
            )}
          </div>
          <div className={`status-pill${busy ? " is-busy" : ""}`}>
            <span className="status-dot" />
            {busy ? "Plotting" : "Ready"}
          </div>
        </header>
        <div className="stage-canvas">
          <Excalidraw theme={theme} excalidrawAPI={handleApiReady} onChange={onCanvasChange} />
        </div>
      </main>

      {showSettings && (
        <SettingsDialog
          provider={activeProvider}
          apiKey={apiKey}
          model={model}
          onKeyChange={(k) => {
            setApiKeyState(k);
            setKey(activeProvider.id, k);
          }}
          onModelChange={(m) => {
            setModelState(m);
            setModel(activeProvider.id, m);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
