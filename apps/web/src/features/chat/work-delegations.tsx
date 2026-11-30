import type { ChatView } from "@domos/agent/view";
import { Button } from "@domos/ui/controls";
import { InlineNotice } from "@domos/ui/message";
import { t, useLocale } from "@domos/ui/use-locale";
import { useState } from "react";
import { client } from "../../client.ts";
import { useBots } from "../bots/use-bots.ts";

const labels: Record<string, string> = {
  get queued() {
    return t("等待执行");
  },
  get running() {
    return t("正在处理");
  },
  get completed() {
    return t("已完成");
  },
  get failed() {
    return t("执行失败");
  },
  get cancelled() {
    return t("已取消");
  },
};
export function WorkDelegations({
  items,
  activity,
}: {
  items: NonNullable<ChatView["delegations"]>;
  activity?: ChatView["activity"];
}) {
  useLocale();
  const { items: bots } = useBots();
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();
  if (!items.length) return null;
  return (
    <section className="work-delegations" aria-label={t("协作任务")}>
      {items.map((item) => (
        <div className="panel-card work-delegation" key={item.id}>
          <InlineNotice>
            {bots.find((bot) => bot.id === item.sender)?.name} →{" "}
            {bots.find((bot) => bot.id === item.recipient)?.name} ·{" "}
            {activity?.find((active) => active.sessionId === item.session)
              ?.waiting ??
              labels[item.status] ??
              item.status}
          </InlineNotice>
          <p>{item.task}</p>
          {item.result && <p>{item.result}</p>}
          {item.error && <p role="alert">{item.error}</p>}
          <Button
            variant="ghost"
            size="small"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("domos:work-open", {
                  detail: { botId: item.session, turnId: undefined },
                }),
              )
            }
          >
            {t("工作记录")}
          </Button>
          {["queued", "running"].includes(item.status) && (
            <Button
              variant="ghost"
              size="small"
              pending={pending === item.id}
              onClick={async () => {
                setPending(item.id);
                setError(undefined);
                try {
                  await client.teams.cancel({
                    sessionId: item.source,
                    id: item.id,
                  });
                } catch (cause) {
                  setError(
                    cause instanceof Error ? cause.message : t("停止失败。"),
                  );
                } finally {
                  setPending(undefined);
                }
              }}
            >
              {t("停止")}
            </Button>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
