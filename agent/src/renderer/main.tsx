import { createRoot } from "react-dom/client";
import type { PreloadApi } from "../main/ipc";
import { App } from "./App";
import "./styles.css";

declare global {
  interface Window {
    agent: PreloadApi;
  }
}

createRoot(document.getElementById("root")!).render(<App api={window.agent} />);
