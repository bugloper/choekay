import { createRoot } from "react-dom/client";
import type { ChoekayApi } from "../shared/api";
import { App } from "./App";
import "./styles.css";

declare global {
  interface Window {
    choekay: ChoekayApi;
  }
}

createRoot(document.getElementById("root")!).render(<App />);
