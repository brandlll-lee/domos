import type { UpdateAction, UpdateState } from "@domos/hosting/desktop";
import { StartupPages } from "@domos/ui/startup";
import { Toast } from "@domos/ui/toast";
import { t, useLocale } from "@domos/ui/use-locale";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { notifyError } from "../notices.tsx";
import "./style.css";

const Updates = createContext<{
  state: UpdateState;
  run(action: UpdateAction): Promise<void>;
} | null>(null);
export const useDesktopUpdates = () => useContext(Updates);

export function DesktopUpdateProvider({ children }: { children: ReactNode }) {
  useLocale();
  const [state, setState] = useState<UpdateState | null>(null);
  const toast = Toast.useToastManager();
  const announced = useRef("");
  useEffect(() => {
    if (!window.domosDesktop) return;
    let active = true;
    let received = false;
    const receive = (event: Event) => {
      received = true;
      setState((event as CustomEvent<UpdateState>).detail);
    };
    window.addEventListener("domos:update", receive);
    void window.domosDesktop
      .update("state")
      .then((result) => {
        if (active && !received && result.ok && result.value)
          setState(result.value);
      })
      .catch(() => {});
    return () => {
      active = false;
      window.removeEventListener("domos:update", receive);
    };
  }, []);
  useEffect(() => {
    if (state?.phase !== "complete" || announced.current === state.version)
      return;
    announced.current = state.version ?? "";
    toast.add({
      title: t("已更新至 {0}", [state.version]),
      description: t("新版已就绪，会话和草稿已保留。"),
    });
    void window.domosDesktop?.update("acknowledge");
  }, [state, toast]);
  async function run(action: UpdateAction) {
    try {
      const result = await window.domosDesktop?.update(action);
      if (!result?.ok) throw new Error(result?.error ?? t("操作未完成。"));
      if (result.value) setState(result.value);
    } catch (error) {
      notifyError(error instanceof Error ? error.message : t("操作未完成。"));
    }
  }
  return (
    <Updates value={state ? { state, run } : null}>
      {children}
      {state?.phase === "installing" &&
        createPortal(
          <div className="desktop-update-screen">
            <StartupPages page="updating" onAction={() => {}} />
          </div>,
          document.body,
        )}
    </Updates>
  );
}
