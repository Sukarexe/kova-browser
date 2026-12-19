import "./styles/tokens.css";
import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
import App from "./App";

// Apply persisted hardware finish & grain synchronously before first paint (zero flash)
try {
  const savedFinish = localStorage.getItem("kova-finish");
  const finish =
    savedFinish === "titanium" || savedFinish === "sage" || savedFinish === "ember"
      ? savedFinish
      : "ember";
  document.documentElement.setAttribute("data-kova-finish", finish);
  const savedGrain = localStorage.getItem("kova-grain");
  document.documentElement.setAttribute("data-kova-grain", savedGrain === "off" ? "off" : "on");
} catch {
  document.documentElement.setAttribute("data-kova-finish", "ember");
  document.documentElement.setAttribute("data-kova-grain", "on");
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
