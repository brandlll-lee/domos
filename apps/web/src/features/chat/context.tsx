import type { EngineRuntimeState } from "@domos/agent/harness/types";
import { EngineMark } from "@domos/ui/avatar";
import { ContextWindow, contextPercent } from "@domos/ui/context-window";
import { Button } from "@domos/ui/controls";
import { locale, numberFormat } from "@domos/ui/locale";
import { t, useLocale } from "@domos/ui/use-locale";
import { client } from "../../client.ts";
import { useWorkAction } from "../bots/details/use-bot-work.ts";

const compactNumber = (value: number) =>
  numberFormat({
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);

const automaticLabel = (state: EngineRuntimeState) =>
  state.contextPolicy?.automatic === "enabled"
    ? t("已开启")
    : state.contextPolicy?.automatic === "disabled"
      ? t("已关闭")
      : state.contextPolicy?.automatic === "native"
        ? t("由引擎管理")
        : t("未提供");

export function ContextRing({
  botId,
  state,
  provider,
  busy,
}: {
  botId: number;
  state?: EngineRuntimeState;
  provider?: string;
  busy: boolean;
}) {
  useLocale();
  const action = useWorkAction();
  const used = state?.contextTokens;
  const capacity = state?.contextWindow;
  const percent = contextPercent(used, capacity);
  const manual = state?.contextPolicy?.manual ?? state?.controls?.compact;
  const compaction = state?.compactionDetails;
  const status =
    state?.compaction === "running"
      ? t("正在压缩…")
      : state?.compaction === "completed"
        ? t("压缩完成")
        : state?.compaction === "uncertain"
          ? t("压缩结果未确认")
          : t("压缩失败");
  const free =
    used != null && capacity != null ? Math.max(0, capacity - used) : null;
  const summary =
    percent == null
      ? t("上下文窗口")
      : t("上下文 {0}% · 剩余 {1}", [
          percent.toFixed(1),
          free == null ? "—" : compactNumber(free),
        ]);
  return (
    <ContextWindow
      used={used}
      capacity={capacity}
      estimated={state?.context?.estimated}
      trigger={
        <button
          type="button"
          className="context-ring"
          data-level={percent != null && percent >= 90 ? "high" : undefined}
          aria-label={t("上下文窗口")}
          title={summary}
        >
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <circle className="context-ring-track" cx="16" cy="16" r="13.5" />
            {percent != null && (
              <circle
                className="context-ring-arc"
                cx="16"
                cy="16"
                r="13.5"
                pathLength={100}
                strokeDasharray={`${percent} 100`}
              />
            )}
          </svg>
          {provider && <EngineMark provider={provider} />}
        </button>
      }
    >
      <div className="context-window-footer">
        {state?.notices?.handoff && (
          <p className="context-window-meta" role="status">
            {state.notices.handoff}
          </p>
        )}
        {state?.compaction && (
          <p className="context-window-status" role="status">
            {status}
          </p>
        )}
        {compaction && (
          <p className="context-window-meta">
            {compaction.beforeTokens?.toLocaleString(locale.language()) ??
              t("未提供")}{" "}
            →{" "}
            {compaction.afterTokens?.toLocaleString(locale.language()) ??
              t("待更新")}{" "}
            Token
          </p>
        )}
        {compaction?.error && (
          <p className="context-window-status" role="alert">
            {compaction.error}
          </p>
        )}
        {action.error && (
          <p className="context-window-status" role="alert">
            {action.error}
          </p>
        )}
        <div className="context-window-actions">
          <p className="context-window-meta">
            {t("自动压缩")}
            {state ? automaticLabel(state) : t("未提供")}
          </p>
          {manual && (
            <Button
              className="context-window-action"
              size="small"
              variant="secondary"
              disabled={busy || action.busy}
              onClick={() =>
                void action.run(["compact", botId], (requestId) =>
                  client.engines.compact({ botId, requestId }),
                )
              }
            >
              {t("压缩上下文")}
            </Button>
          )}
        </div>
      </div>
    </ContextWindow>
  );
}
