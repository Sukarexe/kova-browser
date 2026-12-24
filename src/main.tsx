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
import { PopupMenuWindow } from "./components/overlays/PopupMenuWindow";

// One-time v2.0.6 Sky Blue migration + synchronous first-paint finish/grain apply
try {
  if (localStorage.getItem("kova_accent_migrated_v206") !== "1") {
    const prevFinish = localStorage.getItem("kova-finish");
    if (!prevFinish || prevFinish === "ember") {
      localStorage.setItem("kova-finish", "sky");
    }
    localStorage.setItem("kova_accent_migrated_v206", "1");
  }
  const savedFinish = localStorage.getItem("kova-finish");
  const finish =
    savedFinish === "titanium" || savedFinish === "sage" || savedFinish === "sky"
      ? savedFinish
      : "sky";
  document.documentElement.setAttribute("data-kova-finish", finish);
  const savedGrain = localStorage.getItem("kova-grain");
  document.documentElement.setAttribute("data-kova-grain", savedGrain === "off" ? "off" : "on");
  const savedLang = localStorage.getItem("kova-lang") === "ar" ? "ar" : "en";
  document.documentElement.lang = savedLang;
  document.documentElement.dir = savedLang === "ar" ? "rtl" : "ltr";
} catch {
  document.documentElement.setAttribute("data-kova-finish", "sky");
  document.documentElement.setAttribute("data-kova-grain", "on");
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
}

const isPopupMenu =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("popup") === "menu";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isPopupMenu ? <PopupMenuWindow /> : <App />}
  </React.StrictMode>
);
