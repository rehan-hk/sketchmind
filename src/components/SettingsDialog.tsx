import { useEffect, useRef } from "react";
import type { DiagramProvider } from "../provider";
import { IconClose } from "./icons";

interface SettingsDialogProps {
  provider: DiagramProvider;
  apiKey: string;
  model: string;
  onKeyChange: (k: string) => void;
  onModelChange: (m: string) => void;
  onClose: () => void;
}

export function SettingsDialog({ provider, apiKey, model, onKeyChange, onModelChange, onClose }: SettingsDialogProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="dialog-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" ref={ref}>
        <header className="dialog-head">
          <h2 id="settings-title">Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close settings">
            <IconClose size={16} />
          </button>
        </header>

        <div className="dialog-body">
          <div className="field">
            <span className="field-label">Provider</span>
            <div className="provider-row">
              <span className="provider-name">{provider.name}</span>
              {!provider.requiresKey && <span className="pill pill-ok">no key needed</span>}
            </div>
            {!provider.requiresKey && (
              <p className="field-help">
                Development mode routes every request to your local Agent Relay server — nothing leaves this machine.
              </p>
            )}
          </div>

          {provider.requiresKey && (
            <label className="field">
              <span className="field-label">{provider.keyLabel}</span>
              <input
                type="password"
                className="text-input"
                value={apiKey}
                placeholder="sk-…"
                autoComplete="off"
                onChange={(e) => onKeyChange(e.target.value)}
              />
              <p className="field-help">Stored only in this browser. Requests go straight from you to {provider.name}.</p>
            </label>
          )}

          <label className="field">
            <span className="field-label">Model</span>
            <select className="select-input" value={model} onChange={(e) => onModelChange(e.target.value)}>
              {provider.models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
