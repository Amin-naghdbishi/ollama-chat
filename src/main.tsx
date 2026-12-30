import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Storage } from "./lib/storage";
import { ThemeEngine } from "./lib/themeEngine";
import { BackgroundStore } from "./lib/backgroundStore";
import { initGlassRefractAttribute } from "./components/GlassFilterSvg";
import App from "./App.tsx";
import "./index.css";

// Apply theme, glass refraction attribute, and default background flag synchronously
// before the first React render to eliminate any load flash or brightness/blur jump.
const initialSettings = Storage.getSettings();
const initialTheme = ThemeEngine.applyTheme(initialSettings.theme || "glass-dark");
initGlassRefractAttribute(Boolean(initialTheme.isGlass));
const initialBgUrl = BackgroundStore.getInitialImageSync();
document.documentElement.setAttribute("data-has-bg", initialBgUrl ? "true" : "false");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
