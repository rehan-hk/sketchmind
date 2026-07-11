import { useEffect, useRef, useState } from "react";
import type { ChatMessage, Sketch } from "../history";
import type { Focus } from "../provider";
import { IconSend, IconTrash, IconBack, IconClose, LogoMark, Scribble } from "./icons";

const EXAMPLES = [
  "Auth flow: login form, validate, OAuth fallback, issue JWT, refresh loop",
  "Microservices: API gateway → orders, payments, inventory; Kafka between them",
  "ER model for a project tracker: users, teams, projects, tasks, comments",
];

const KIND_LABEL: Record<string, string> = {
  flowchart: "Flowchart",
  architecture: "Architecture",
  er: "ER diagram",
  mindmap: "Mind map",
  sequence: "Sequence",
};

function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export interface PlotProgress {
  done: number;
  total: number;
}

interface ChatPanelProps {
  view: "chat" | "history";
  sketches: Sketch[];
  active: Sketch | null;
  busy: boolean;
  progress: PlotProgress | null;
  providerName: string;
  isLocal: boolean;
  focus: Focus | null;
  onSend: (prompt: string) => void;
  onOpenSketch: (id: string) => void;
  onDeleteSketch: (id: string) => void;
  onBackToChat: () => void;
  onClearFocus: () => void;
}

export function ChatPanel(props: ChatPanelProps) {
  const { view, sketches, active, busy, progress, focus } = props;
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const messages = active?.messages ?? [];
  const lastText = messages[messages.length - 1]?.text;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // don't yank the view back down while the user is scrolled up rereading —
    // only follow the stream when they're already near the bottom
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    if (nearBottom || view === "history") el.scrollTop = el.scrollHeight;
  }, [messages.length, progress?.done, view, lastText]);

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    setDraft("");
    props.onSend(t);
  }

  return (
    <section className="panel" aria-label="Chat">
      <header className="panel-head">
        <div className="wordmark">
          <span className="wordmark-text">
            SketchMind
            <Scribble />
          </span>
        </div>
        <span className={`env-chip${props.isLocal ? " is-local" : ""}`} title={`Provider: ${props.providerName}`}>
          {props.isLocal ? "local relay" : props.providerName}
        </span>
      </header>

      {view === "history" ? (
        <div className="panel-body" ref={scrollRef}>
          <div className="history-head">
            <button className="ghost-btn" onClick={props.onBackToChat} aria-label="Back to chat">
              <IconBack size={15} />
              <span>Back</span>
            </button>
            <span className="history-count">
              {sketches.length} {sketches.length === 1 ? "sketch" : "sketches"}
            </span>
          </div>
          {sketches.length === 0 && <p className="history-empty">Nothing here yet — your sketches will show up as you draw them.</p>}
          <ul className="history-list">
            {sketches.map((s) => (
              <li key={s.id}>
                <button
                  className={`history-item${active?.id === s.id ? " is-active" : ""}`}
                  onClick={() => props.onOpenSketch(s.id)}
                >
                  <span className="history-title">{s.title}</span>
                  <span className="history-meta">
                    {s.spec ? `${s.spec.nodes.length} nodes` : "no drawing"} · {timeAgo(s.updatedAt)}
                  </span>
                </button>
                <button
                  className="history-delete"
                  onClick={() => props.onDeleteSketch(s.id)}
                  title="Delete sketch"
                  aria-label={`Delete sketch: ${s.title}`}
                >
                  <IconTrash size={15} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="panel-body" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="empty-state">
              <div className="empty-mark">
                <LogoMark size={40} />
              </div>
              <h1 className="empty-title">Draw your ideas</h1>
              <p className="empty-sub">
                Describe a system, flow, or data model — watch it get sketched onto the canvas, then discuss and edit
                it in the same chat.
              </p>
              <div className="example-chips">
                {EXAMPLES.map((ex) => (
                  <button key={ex} className="chip" onClick={() => send(ex)} disabled={busy}>
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ol className="msg-list">
              {messages.map((m, i) => (
                <Message key={m.id} msg={m} progress={i === messages.length - 1 ? progress : null} />
              ))}
            </ol>
          )}
        </div>
      )}

      <footer className="composer-wrap">
        {focus && (
          <div className="focus-row">
            <span className="focus-chip">About: {focus.labels.join(", ")}</span>
            <button className="focus-clear" onClick={props.onClearFocus} aria-label="Clear focus" title="Clear focus">
              <IconClose size={12} />
            </button>
          </div>
        )}
        <div className="composer">
          <textarea
            className="composer-input"
            placeholder={focus ? `Ask about ${focus.labels.join(", ")}…` : "Describe a diagram, or ask about this one…"}
            rows={1}
            value={draft}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(draft);
              }
            }}
          />
          <div className="composer-bar">
            <span className="composer-hint">{busy ? "Working…" : "Enter to send · Shift+Enter for a new line"}</span>
            <button
              className="send-btn"
              onClick={() => send(draft)}
              disabled={busy || !draft.trim()}
              aria-label="Send"
              title="Send"
            >
              <IconSend size={16} />
            </button>
          </div>
        </div>
      </footer>
    </section>
  );
}

function Message({ msg, progress }: { msg: ChatMessage; progress: PlotProgress | null }) {
  if (msg.role === "user") {
    return (
      <li className="msg msg-user">
        <p>{msg.text}</p>
      </li>
    );
  }
  const streaming = msg.status === "streaming";
  return (
    <li className={`msg msg-bot status-${msg.status ?? "done"}`}>
      {msg.status !== "error" && msg.text && (
        <p className="plot-note">
          {msg.text}
          {streaming && <span className="caret" aria-hidden="true" />}
        </p>
      )}
      {msg.status === "thinking" && (
        <div className="plot-line">
          <span className="plot-dot" />
          <span className="mono">sketching…</span>
        </div>
      )}
      {msg.status === "plotting" && (
        <div className="plot-live">
          <div className="plot-line">
            <span className="plot-dot" />
            <span className="mono">
              {progress ? `plotting ${progress.done}/${progress.total}` : "redrawing…"}
            </span>
          </div>
          {progress && progress.total > 0 && (
            <div className="plot-track" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
              <div className="plot-fill" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
          )}
        </div>
      )}
      {msg.status === "done" && msg.meta && (
        <div className="plot-badges">
          <span className="kind-badge">{KIND_LABEL[msg.meta.kind] ?? msg.meta.kind}</span>
          <span className="mono plot-stats">
            {msg.meta.nodes} nodes · {msg.meta.edges} edges · {(msg.meta.ms / 1000).toFixed(1)}s
          </span>
        </div>
      )}
      {msg.status === "error" && <p className="plot-error">{msg.text}</p>}
    </li>
  );
}
