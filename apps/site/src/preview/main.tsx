import "./desktop.ts";
import "@fontsource-variable/geist";
import "@fontsource-variable/noto-sans-sc/wght.css";
import "@domos/ui/style.css";
import "../../../web/src/features/chat/style.css";
import { prepareAvatarImages, thumbnailEyes } from "@domos/ui/avatar";
import { activateLanguage } from "@domos/ui/locale";
import { initializeTheme, ThemeProvider } from "@domos/ui/theme";
import { IconContext } from "@phosphor-icons/react/dist/lib/context";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ChatPage } from "../../../web/src/features/chat/page.tsx";
import { ApplicationNotices } from "../../../web/src/features/notices.tsx";
import { LanguageProvider } from "../../../web/src/features/settings/language.tsx";
import { SettingsRoot } from "../../../web/src/features/settings/root.tsx";
import {
  saveWorkspaceView,
  workspaceView,
} from "../../../web/src/features/shell/workspace-state.ts";
import { DesktopUpdateProvider } from "../../../web/src/features/updates/state.tsx";
import { copy, currentLanguage } from "../language.ts";
import { computerScope, resetClient } from "./client.ts";
import { bots, computer, conversations, resetData } from "./data.ts";
import { onElement, readTour, tour } from "./tour.ts";

if (!localStorage.getItem("domos:appearance:v1"))
  localStorage.setItem("domos:appearance:v1", "dark");
const initialTheme = initializeTheme();
function prepareWorkspace() {
  const key = `domos:workspace:v1:${computerScope}`;
  const modes = new Map(
    conversations.map((item) => [
      item.id,
      Math.random() < 0.5 ? ("im" as const) : ("agent" as const),
    ]),
  );
  const initialBot = bots.find((bot) => bot.id === 2) ?? bots[0];
  if (!initialBot) throw new Error("Demo computer has no Bots");
  const id =
    computer.id === "local"
      ? (tour?.conversation ?? initialBot.id)
      : initialBot.id;
  if (tour) {
    document.documentElement.dataset.demoStep = "preparing";
    history.replaceState(
      null,
      "",
      `${location.search}${tour.id === "team" ? "#team/launch" : `#bot/${id}`}`,
    );
    localStorage.setItem(
      "domos:layout:v1",
      JSON.stringify({ sidebar: 224, inspector: 400, collapsed: false }),
    );
    document.documentElement.dataset.tour = tour.id;
  }
  localStorage.setItem(
    key,
    JSON.stringify({
      mode: tour
        ? "agent"
        : modes.get(Number(location.hash.split("/").at(-1)) || id),
      contact: tour?.id === "team" ? "#team/launch" : `#bot/${id}`,
      expandedBots: Object.fromEntries(bots.map((bot) => [bot.id, true])),
      panels: Object.fromEntries(
        conversations.map((item) => [
          item.id,
          {
            open: Boolean(
              tour &&
                ["agents", "files", "memory", "routines"].includes(tour.id),
            ),
            tab: "settings",
            detail: tour?.detail ?? "root",
            project: tour
              ? { path: "src/search.ts", expanded: ["src"] }
              : undefined,
          },
        ]),
      ),
    }),
  );
  return { modes, id };
}
let { modes, id } = prepareWorkspace();
await activateLanguage(currentLanguage());
void prepareAvatarImages(thumbnailEyes);
const element = document.getElementById("root");
if (!element) throw new Error("Preview root is missing");
const root = element;
const currentId = () => Number(location.hash.split("/").at(-1)) || id;
let selected = currentId();
window.addEventListener("hashchange", () => {
  const next = currentId();
  modes.set(selected, workspaceView().mode ?? "agent");
  saveWorkspaceView({ mode: modes.get(next) ?? "agent" });
  selected = next;
});
function Preview() {
  useEffect(() => {
    const cleanups: (() => void)[] = [];
    let mounted = true;
    const ready = () => {
      if (!mounted) return;
      if (tour)
        void import("./playback.ts").then(({ startPlayback }) => {
          if (mounted) cleanups.push(startPlayback());
        });
      else parent.postMessage({ type: "domos-demo-ready" }, location.origin);
    };
    cleanups.push(
      onElement(".workspace", () => {
        if (tour?.id === "agents")
          cleanups.push(
            onElement(".model-selector-trigger", (element) => {
              element.click();
              cleanups.push(onElement(".model-selector-popup", ready));
            }),
          );
        else if (tour?.id === "computers") {
          const contacts =
            document.querySelector<HTMLElement>(".contacts-trigger");
          if (contacts?.getBoundingClientRect().width) contacts.click();
          cleanups.push(
            onElement(".environment-trigger", (element) => {
              element.click();
              cleanups.push(onElement("[role=menu]", ready));
            }),
          );
        } else if (tour?.id === "memory")
          cleanups.push(
            onElement(".panel-row:has(.panel-row-label)", () => {
              const memory = Array.from(
                document.querySelectorAll<HTMLElement>(".panel-row"),
              ).find((element) => element.textContent?.includes(copy("记忆")));
              memory?.click();
              cleanups.push(onElement(".memory-dialog", ready));
            }),
          );
        else requestAnimationFrame(() => requestAnimationFrame(ready));
      }),
    );
    return () => {
      mounted = false;
      for (const cleanup of cleanups) cleanup();
    };
  }, []);
  return <ChatPage />;
}
const application = createRoot(root);
let generation = 0;
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) application.unmount();
});
function render() {
  application.render(
    <IconContext value={{ size: 18, weight: "regular", "aria-hidden": true }}>
      <LanguageProvider initialPreference={currentLanguage()}>
        <ThemeProvider initialPreference={initialTheme}>
          <ApplicationNotices>
            <DesktopUpdateProvider>
              <SettingsRoot admin standalone>
                <Preview key={generation} />
              </SettingsRoot>
            </DesktopUpdateProvider>
          </ApplicationNotices>
        </ThemeProvider>
      </LanguageProvider>
    </IconContext>,
  );
}
render();

let search = location.search;
function navigate() {
  search = location.search;
  readTour();
  resetData();
  resetClient();
  ({ modes, id } = prepareWorkspace());
  selected = currentId();
  generation++;
  render();
}
window.addEventListener("popstate", () => {
  if (location.search !== search) navigate();
});
window.addEventListener("message", (event) => {
  if (
    event.origin !== location.origin ||
    event.source !== parent ||
    event.data?.type !== "domos-demo"
  )
    return;
  if (event.data.action === "visibility" && !tour) {
    if (event.data.visible) render();
    else application.render(null);
    return;
  }
});
