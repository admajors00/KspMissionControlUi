import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/vt323";
import "@fontsource/share-tech-mono";
import "@fontsource/stardos-stencil/700.css";
import "./ui/theme.css";
import "./ui/styles.css";
import { ServicesProvider } from "./app/ServicesProvider";
import { createServices } from "./app/services";
import { browserStorage } from "./core/lib/storage";
import { App } from "./shell/App";

const services = createServices({ storage: browserStorage });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <App />
    </ServicesProvider>
  </StrictMode>,
);
