import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import "./styles/tokens.css";
import "./styles/brand-tokens.css";
import "./styles/apple-tokens.css";
import "./styles/index.css";
import { App } from "./App";

gsap.registerPlugin(useGSAP);

const el = document.getElementById("root");
if (el) {
  createRoot(el).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
