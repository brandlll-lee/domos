import { t, useLocale } from "@domos/ui/use-locale";
import { useCallback, useEffect, useState } from "react";
import { client } from "../../client.ts";
import { useErrorNotice } from "../notices.tsx";
import { userError } from "../user-error.ts";

export type ComputerService = "browser" | "desktop";
export const serviceLabels = {
  get browser() {
    return t("浏览器");
  },
  get desktop() {
    return t("桌面");
  },
};

export function useComputerServices(botId: number, active = true) {
  useLocale();
  const [state, setState] =
    useState<Awaited<ReturnType<typeof client.computer.services>>>();
  const [busy, setBusy] = useState<ComputerService>();
  const [error, setError] = useState<string>();
  const load = useCallback(
    (signal?: AbortSignal) => {
      setError(undefined);
      void client.computer
        .services({ botId }, { signal })
        .then(setState)
        .catch((cause) => {
          if (!signal?.aborted)
            setError(userError(cause, t("无法读取电脑状态。请重试。")));
        });
    },
    [botId],
  );
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [active, load]);
  async function configure(
    service: ComputerService,
    enabled: boolean,
    install = false,
  ) {
    if (busy) return;
    setBusy(service);
    setError(undefined);
    try {
      const next = await client.computer.service({
        botId,
        service,
        enabled,
        install,
      });
      setState(next);
      if (install && !next[service].available)
        setError(next[service].error ?? t("浏览器未能连接。请重试。"));
      return next[service].available;
    } catch (cause) {
      setError(userError(cause, t("电脑服务未能连接。请重试。")));
    } finally {
      setBusy(undefined);
    }
  }
  useErrorNotice(error, () => load());
  return {
    state,
    busy,
    error,
    configure,
    async changeMode(mode: "headless" | "headed") {
      if (busy) return false;
      setBusy("browser");
      setError(undefined);
      try {
        const next = await client.computer.browserMode({
          botId,
          mode,
          confirmRestart: true,
        });
        setState(next);
        if (!next.browser.available) {
          setError(
            next.browser.error ?? t("浏览器未能启动。可以切换回原模式。"),
          );
          return false;
        }
        return true;
      } catch (cause) {
        setError(userError(cause, t("浏览器模式切换失败。请检查工作电脑。")));
        return false;
      } finally {
        setBusy(undefined);
      }
    },
    reload: () => load(),
  };
}
