import { useRef } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";

export default function App() {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Excalidraw excalidrawAPI={(api) => (apiRef.current = api)} />
    </div>
  );
}
