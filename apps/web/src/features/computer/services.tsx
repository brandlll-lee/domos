import { Button, Switch } from "@domos/ui/controls";
import { Dialog } from "@domos/ui/dialog";
import { PanelGroup } from "@domos/ui/panel";
import { SettingRow } from "@domos/ui/setting-row";
import { t, useLocale } from "@domos/ui/use-locale";
import { useState } from "react";
import { ComputerDecision } from "./decision.tsx";
import { useComputerServices } from "./use-services.ts";

export function ComputerServices({
  botId,
  admin,
  configuring,
  onConfigure,
}: {
  botId: number;
  admin: boolean;
  configuring: boolean;
  onConfigure: () => void;
}) {
  useLocale();
  const { state, busy, configure, changeMode } = useComputerServices(
    botId,
    !configuring,
  );
  const [mode, setMode] = useState<"headless" | "headed">();
  return (
    <>
      {!configuring && (
        <PanelGroup title={t("电脑权限")}>
          <SettingRow
            title={t("浏览器")}
            description={state?.browser.enabled ? t("已允许") : t("未允许")}
          >
            <Switch
              label={t("允许浏览器")}
              checked={state?.browser.enabled ?? false}
              disabled={!admin || Boolean(busy) || !state}
              onCheckedChange={(enabled) => void configure("browser", enabled)}
            />
          </SettingRow>
          {state?.browser.enabled && (
            <SettingRow
              title={t("浏览器模式")}
              description={
                state.browser.mode === "headed"
                  ? t("有界面 · Agent 专用浏览器")
                  : state.browser.mode === "headless"
                    ? t("无界面 · Agent 专用浏览器")
                    : t("模式待确认")
              }
            >
              <Button
                variant="secondary"
                size="small"
                disabled={!admin || Boolean(busy) || !state.browser.mode}
                onClick={() =>
                  setMode(
                    state.browser.mode === "headed" ? "headless" : "headed",
                  )
                }
              >
                {state.browser.mode === "headed"
                  ? t("切换为无界面")
                  : t("尝试有界面模式")}
              </Button>
            </SettingRow>
          )}
          <SettingRow
            title={t("桌面")}
            description={state?.desktop.enabled ? t("已允许") : t("未允许")}
          >
            <Switch
              label={t("允许桌面")}
              checked={state?.desktop.enabled ?? false}
              disabled={!admin || Boolean(busy) || !state}
              onCheckedChange={(enabled) => void configure("desktop", enabled)}
            />
          </SettingRow>
        </PanelGroup>
      )}
      <Dialog
        open={Boolean(mode)}
        onOpenChange={(open) => {
          if (!busy && !open) setMode(undefined);
        }}
        title={t("重启并切换浏览器？")}
        description={t(
          "当前标签页和未提交的内容会关闭。保存的登录信息继续使用。请先结束电脑任务并交还控制权。有界面浏览器会在 Bot 的工作电脑上打开。切换不保证网站放行。",
        )}
        footer={
          <div className="dialog-actions">
            <Button
              variant="secondary"
              disabled={Boolean(busy)}
              onClick={() => setMode(undefined)}
            >
              {t("取消")}
            </Button>
            <Button
              pending={busy === "browser"}
              onClick={() => {
                if (mode)
                  void changeMode(mode).then((ok) => {
                    if (ok) setMode(undefined);
                  });
              }}
            >
              {t("确认重启")}
            </Button>
          </div>
        }
      >
        {null}
      </Dialog>
      <ComputerDecision
        botId={botId}
        admin={admin}
        configuring={configuring}
        onConfigure={onConfigure}
      />
    </>
  );
}
