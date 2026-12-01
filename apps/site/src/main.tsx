import { themeStyles } from "@domos/ui/tokens";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/noto-sans-sc/wght.css";
import "../../../packages/ui/src/web/avatar.css";
import "../../../packages/ui/src/web/controls.css";
import { App } from "./page.tsx";
import "./style.css";

const style = document.createElement("style");
style.textContent = themeStyles;
document.head.append(style);
const root = document.getElementById("root");
if (!root) throw new Error("Website root is missing");
createRoot(root).render(<App />);
