import { createRoot } from "react-dom/client";
import { App } from "../App";
import "../styles.css";
import { createWebBridge } from "./bridge";

createRoot(document.getElementById("root")!).render(<App api={createWebBridge()} />);
