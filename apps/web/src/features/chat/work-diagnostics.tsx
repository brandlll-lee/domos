import type { EngineRun } from "@domos/agent/harness/types";
import { Button } from "@domos/ui/controls";
import { t, useLocale } from "@domos/ui/use-locale";
import { useState } from "react";

export function WorkDiagnostics({ run }: { run?: EngineRun }) {
  useLocale();
  const [notice, setNotice] = useState("");
  const evidence = run?.evidence;
  const usage = evidence
    ? {
        pending: t("入账结果待确认"),
        missing: t("未收到用量"),
        recorded: t("已入账"),
        failed: t("入账失败，执行结果保留"),
      }[evidence.usage]
    : t("未知");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            provider: run?.provider,
            model: run?.model,
            turnId: run?.turnId,
            nativeTurnId: run?.nativeId,
            sessionId: run?.sessionId,
            status: run?.status,
            startedAt: run?.startedAt,
            endedAt: run?.endedAt,
            taskId: evidence?.taskId,
            nativeSessionId: evidence?.nativeSessionId,
            version: evidence?.version,
            usage: evidence?.usage,
            counters: evidence?.counters,
            toolCalls: evidence?.toolCalls,
            missingResults: evidence?.missingResults,
            errorCode: evidence?.errorCode,
            coverage: "received-native-events",
          },
          null,
          2,
        ),
      );
      setNotice(t("已复制，不含聊天正文和工具参数"));
    } catch {
      setNotice(t("复制失败，请允许剪贴板访问"));
    }
  };
  return (
    <>
      <dl>
        <dt>{t("任务")}</dt>
        <dd>{evidence?.taskId ?? t("历史记录未保存")}</dd>
        <dt>{t("引擎")}</dt>
        <dd>
          {run?.provider ?? t("未知")} · {evidence?.version ?? t("版本未知")}
        </dd>
        <dt>{t("原生会话")}</dt>
        <dd>{evidence?.nativeSessionId ?? t("未知")}</dd>
        <dt>{t("用量")}</dt>
        <dd>{usage}</dd>
        <dt>{t("工具结果缺口")}</dt>
        <dd>
          {evidence?.missingResults === undefined
            ? t("未知")
            : `${evidence.missingResults} / ${evidence.toolCalls}`}
        </dd>
        {evidence?.errorCode !== undefined && (
          <>
            <dt>{t("错误码")}</dt>
            <dd>{evidence.errorCode}</dd>
          </>
        )}
      </dl>
      <p>
        {t(
          "范围：已接收的原生事件。时间线使用接收时间，原生时间缺失时不推算。",
        )}
      </p>
      <Button variant="secondary" onClick={() => void copy()}>
        {t("复制诊断信息")}
      </Button>
      {notice && <p role="status">{notice}</p>}
    </>
  );
}
