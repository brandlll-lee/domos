import type { Bot } from "@domos/agent/bots";
import { Collapsible } from "@domos/ui/disclosure";
import { t, useLocale } from "@domos/ui/use-locale";
import { useMemo, useState } from "react";
import { AgentSubagents } from "./agent-subagents.tsx";
import type { AgentWorkGroup } from "./agent-timeline.ts";
import { WorkEntry } from "./work-entry.tsx";
import { workStatus, workSubagents, workTime } from "./work-state.ts";
import { WorkingPresence } from "./working-presence.tsx";

export function AgentTurnWork({
  group,
  botId,
  bot,
  connected,
  seen,
}: {
  group: AgentWorkGroup;
  botId: number;
  bot: Bot;
  connected: boolean;
  seen?: ReadonlySet<string>;
}) {
  const uiLanguage = useLocale();
  const { turn, summary } = group;
  const [open, setOpen] = useState(turn.active);
  const agents = // biome-ignore lint/correctness/useExhaustiveDependencies: Work labels read the shared language store.
    useMemo(() => workSubagents(turn), [turn, uiLanguage]);
  const children = new Set(
    agents.flatMap((agent) => agent.steps.map((item) => item.id)),
  );
  const steps = group.items.filter(
    (item) => item.kind !== "text" && !children.has(item.id),
  );
  const duration = workTime(turn.startedAt, turn.endedAt);
  const status =
    turn.status === "ended"
      ? t("工作了 {0}", [duration === "—" ? t("耗时未知") : duration])
      : `${workStatus(turn.status)}${duration === "—" ? "" : ` · ${duration}`}`;
  const label =
    summary && turn.active ? (
      <WorkingPresence
        bot={bot}
        activity={{
          id: turn.id,
          label: connected ? turn.title : t("连接中断，状态待更新"),
          working: connected && turn.working,
        }}
        showName={Boolean(turn.author) || bot.id !== botId}
      />
    ) : summary ? (
      `${turn.author ? `${turn.author.name} · ` : ""}${status}`
    ) : (
      t("{0} 项活动", [steps.length])
    );
  return (
    <section
      className="agent-turn-work"
      aria-label={t("回合工作记录")}
      data-run-id={turn.id}
      data-summary={summary}
    >
      <div className="agent-turn-heading">
        {steps.length || turn.active ? (
          <Collapsible label={label} open={open} onOpenChange={setOpen}>
            <ol className="agent-work-steps" aria-label={t("工作步骤")}>
              {steps.map((item) => (
                <WorkEntry
                  key={item.id}
                  item={item}
                  botId={turn.sessionId ?? botId}
                  connected={connected}
                  compact
                  animate={
                    turn.active &&
                    connected &&
                    seen !== undefined &&
                    !seen.has(`${turn.id}:${item.message.id}:${item.id}`)
                  }
                />
              ))}
            </ol>
          </Collapsible>
        ) : (
          <span className="agent-turn-label">{label}</span>
        )}
      </div>
      {summary && (
        <AgentSubagents
          agents={agents}
          provider={turn.run?.provider}
          botId={turn.sessionId ?? botId}
          connected={connected}
        />
      )}
    </section>
  );
}
