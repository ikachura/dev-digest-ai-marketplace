import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Base styles first, so that page styles imported by App win ties.
import "./styles/theme.css";
import "./styles/base.css";
import { App } from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
