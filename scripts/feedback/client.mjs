// Browser entry for the Agentation toolbar. Bundled in memory by the local QA preview and never part of web/.
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { Agentation } from "agentation";

// Below 1000 px the app's tab bar sits at the bottom. Keep the toolbar clear of it.
const style = document.createElement("style");
style.textContent =
  "@media (max-width: 999px) { agentation-toolbar { bottom: calc(84px + env(safe-area-inset-bottom, 0px)); } }";
document.head.append(style);

const host = document.createElement("div");
host.id = "qa-feedback";
document.body.append(host);
createRoot(host).render(
  createElement(Agentation, {
    appName: "ZWEI",
    // Screens are hash routes, so each one keeps its own annotations.
    useHashLocation: true,
    endpoint: `${location.origin}/__qa-agentation`,
  }),
);
