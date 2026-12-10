import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/vt323";
import "@fontsource/share-tech-mono";
import "@fontsource/stardos-stencil/700.css";
import "./ui/theme.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
