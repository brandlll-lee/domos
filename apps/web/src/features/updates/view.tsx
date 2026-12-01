import type { UpdateState } from "@domos/hosting/desktop";
import { Button } from "@domos/ui/controls";
import { Collapsible } from "@domos/ui/disclosure";
import { MessageMarkdown } from "@domos/ui/markdown";
import { Popover } from "@domos/ui/popover";
import { Progress } from "@domos/ui/progress";
import { SettingRow } from "@domos/ui/setting-row";
import { t, useLocale } from "@domos/ui/use-locale";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { CubeIcon } from "@phosphor-icons/react/dist/csr/Cube";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useState } from "react";
import { useDesktopUpdates } from "./state.tsx";

function presentation(state: UpdateState) {
  switch (state.phase) {
    case "checking":
      return {
        title: t("正在检查更新"),
        caption: t("正在检查此设备可用的版本。"),
        busy: true,
      };
    case "available":
      return {
        title: t("发现新版本"),
        caption: state.version,
        action: "download" as const,
        label: t("更新并重启"),
      };
    case "downloading":
      return {
        title: t("正在下载更新"),
        caption: t("下载期间可以继续使用。安全时会自动重启。"),
        busy: true,
      };
    case "verifying":
      return {
        title: t("正在校验安装包"),
        caption: t("正在检查下载文件的完整性。"),
        busy: true,
      };
    case "waiting":
      return {
        title: t("等待工作结束"),
        caption: state.reason ? t(state.reason) : t("正在保存草稿并准备更新。"),
        action: "cancel" as const,
        label: t("取消自动安装"),
      };
    case "ready":
      return {
        title: t("更新已准备好"),
        caption: t("安装包已下载。你可以选择何时重启。"),
        action: "install" as const,
        label: t("重启更新"),
      };
    case "error":
      return {
        title:
          state.failure === "check"
            ? t("无法检查更新")
            : state.failure === "download"
              ? t("下载中断")
              : t("无法安装更新"),
        caption:
          state.failure === "install"
            ? t("安装尚未完成，会话和草稿已保留。请重试。")
            : t("请检查网络连接，然后重试。"),
        action:
          state.failure === "check"
            ? ("check" as const)
            : state.failure === "download"
              ? ("download" as const)
              : ("install" as const),
        label: t("重试"),
      };
    case "complete":
      return {
        title: t("已更新至 {0}", [state.currentVersion]),
        caption: t("新版已就绪，会话和草稿已保留。"),
        action: "acknowledge" as const,
        label: t("知道了"),
      };
    default:
      return {
        title: t("已是最新版本"),
        caption: t("此设备已安装最新的可用版本。"),
      };
  }
}

function UpdateIcon({ state }: { state: UpdateState }) {
  if (
    ["checking", "downloading", "verifying", "installing"].includes(state.phase)
  )
    return <span className="button-spinner" aria-hidden="true" />;
  const Icon =
    state.phase === "error"
      ? WarningCircleIcon
      : state.phase === "waiting"
        ? ClockIcon
        : state.phase === "complete" ||
            state.phase === "latest" ||
            state.phase === "idle"
          ? CheckIcon
          : state.phase === "available"
            ? DownloadSimpleIcon
            : ArrowsClockwiseIcon;
  return <Icon aria-hidden="true" data-phase={state.phase} />;
}

function UpdateBody({
  card = false,
  onDetails,
}: {
  card?: boolean;
  onDetails?: () => void;
}) {
  const updates = useDesktopUpdates();
  if (!updates) return null;
  const { state, run } = updates;
  const view = presentation(state);
  const meter = ["downloading", "verifying"].includes(state.phase);
  return (
    <>
      <div className="update-heading">
        <UpdateIcon state={state} />
        <h3 key={view.title} className="update-swap">
          {view.title}
        </h3>
        {!card &&
          state.phase === "downloading" &&
          state.progress !== undefined && (
            <span className="update-percent">{state.progress}%</span>
          )}
        {card && !view.busy && state.phase !== "waiting" && (
          <Button
            variant="ghost"
            size="icon-small"
            aria-label={t("稍后")}
            onClick={() => void run("later")}
          >
            <XIcon />
          </Button>
        )}
      </div>
      <p key={view.caption} className="update-caption update-swap">
        {view.caption}
      </p>
      {!card && meter && (
        <div className="update-progress">
          <Progress value={state.progress ?? null} label={view.title} />
        </div>
      )}
      <div className="update-actions">
        {view.action && (
          <Button
            variant={state.phase === "waiting" ? "secondary" : "primary"}
            size="small"
            onClick={() => void run(view.action)}
          >
            {state.phase === "ready" && <ArrowsClockwiseIcon />}
            {view.label}
          </Button>
        )}
        {card && view.busy && (
          <Button size="small" disabled aria-label={view.title}>
            {state.phase === "downloading" && state.progress !== undefined ? (
              <span className="update-percent">{state.progress}%</span>
            ) : (
              <span className="button-spinner" aria-hidden="true" />
            )}
          </Button>
        )}
        {!card && state.phase === "available" && (
          <Button
            variant="ghost"
            size="small"
            onClick={() => void run("later")}
          >
            {t("稍后")}
          </Button>
        )}
        {state.phase === "error" &&
          (card ? (
            <Button variant="ghost" size="small" onClick={onDetails}>
              {t("查看详情")}
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="small"
              onClick={() => void run("release")}
            >
              {t("下载安装包")}
            </Button>
          ))}
      </div>
      {card && meter && (
        <div className="update-progress">
          <Progress value={state.progress ?? null} label={view.title} />
        </div>
      )}
    </>
  );
}

export function UpdatePrompt({
  compact,
  onDetails,
}: {
  compact: boolean;
  onDetails: () => void;
}) {
  useLocale();
  const updates = useDesktopUpdates();
  const visible = Boolean(
    updates &&
      !updates.state.hidden &&
      !["idle", "latest", "complete", "installing"].includes(
        updates.state.phase,
      ),
  );
  const [shown, setShown] = useState(visible);
  useEffect(() => {
    if (visible) {
      setShown(true);
      return;
    }
    const timer = setTimeout(
      () => setShown(false),
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180,
    );
    return () => clearTimeout(timer);
  }, [visible]);
  if (!updates || !shown) return null;
  const card = (
    <section
      className="update-card"
      data-leaving={!visible || undefined}
      inert={!visible}
      aria-label={t("应用更新")}
    >
      <UpdateBody card onDetails={onDetails} />
    </section>
  );
  if (!compact) return <div className="desktop-update-slot">{card}</div>;
  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <Button
            className="update-entry"
            variant="secondary"
            size="icon"
            aria-label={t("查看应用更新")}
          >
            <UpdateIcon state={updates.state} />
          </Button>
        }
      />
      <Popover.Portal>
        <Popover.Positioner
          side="right"
          align="end"
          sideOffset={12}
          collisionPadding={12}
          className="update-popover-positioner"
        >
          <Popover.Popup className="update-popover">{card}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function UpdateSettings() {
  useLocale();
  const updates = useDesktopUpdates();
  const [open, setOpen] = useState(false);
  if (!updates) return null;
  const { state, run } = updates;
  return (
    <section className="settings-group">
      <h3>{t("应用更新")}</h3>
      <div className="settings-card update-settings">
        <SettingRow
          title={
            <span className="update-version-mark">
              <span className="update-app-mark">
                <CubeIcon />
              </span>
              <span>
                Domos
                {state.currentVersion.includes("-") && (
                  <span className="update-version-pill">Alpha</span>
                )}
                <span className="update-version">
                  {state.currentVersion} · Windows x64
                </span>
              </span>
            </span>
          }
        >
          <Button
            variant="secondary"
            size="small"
            disabled={[
              "checking",
              "downloading",
              "verifying",
              "waiting",
              "ready",
              "installing",
            ].includes(state.phase)}
            onClick={() => void run("check")}
          >
            {t("检查更新")}
          </Button>
        </SettingRow>
        {state.phase !== "idle" && (
          <div className="update-detail">
            <UpdateBody />
          </div>
        )}
        <Collapsible
          className="update-notes"
          label={t("版本说明")}
          open={open}
          onOpenChange={setOpen}
        >
          <div className="release-notes-content">
            <p>{state.version ?? state.currentVersion}</p>
            {state.notes && (
              <div className="update-notes-text">
                <MessageMarkdown>{state.notes}</MessageMarkdown>
              </div>
            )}
            <p>{t("Alpha 安装包未签名，Windows 可能显示安全提示。")}</p>
          </div>
        </Collapsible>
      </div>
      <p className="update-local-note">
        {t("仅更新此设备上的 Domos。已连接电脑上的服务不会更新。")}
      </p>
    </section>
  );
}
