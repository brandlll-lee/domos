import { EngineMark } from "@domos/ui/avatar";
import { Disclosure } from "@domos/ui/disclosure";
import { t, useLocale } from "@domos/ui/use-locale";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { WorkEntry } from "./work-entry.tsx";
import { type workSubagents, workTime } from "./work-state.ts";

const states: Record<string, string> = {
  get running() {
    return t("进行中");
  },
  get busy() {
    return t("进行中");
  },
  get pendingInit() {
    return t("等待启动");
  },
  get completed() {
    return t("已完成");
  },
  get idle() {
    return t("已完成");
  },
  get errored() {
    return t("执行失败");
  },
  get shutdown() {
    return t("已结束");
  },
  get notFound() {
    return t("未找到");
  },
  get unknown() {
    return t("状态未提供");
  },
  get uncertain() {
    return t("状态待核对");
  },
};

export function AgentSubagents({
  agents,
  provider,
  botId,
  connected,
}: {
  agents: ReturnType<typeof workSubagents>;
  provider?: string;
  botId: number;
  connected: boolean;
}) {
  useLocale();
  if (!agents.length) return null;
  const running = agents.filter((agent) =>
    ["running", "busy", "pendingInit"].includes(agent.status),
  ).length;
  const mark = provider ? <EngineMark provider={provider} /> : <UserIcon />;
  return (
    <Disclosure
      className="agent-subagents"
      label={
        <span className="agent-subagents-label">
          <span className="agent-subagents-avatars" aria-hidden="true">
            {agents.slice(0, 3).map((agent) => (
              <span key={agent.id}>{mark}</span>
            ))}
            {agents.length > 3 && <span>+{agents.length - 3}</span>}
          </span>
          <span>
            {agents.length} {t(" 个子任务")}
          </span>
          {running > 0 && (
            <span className="agent-subagents-state">
              {connected
                ? t("{0} 个进行中", [running])
                : t("连接中断，状态待更新")}
            </span>
          )}
        </span>
      }
    >
      <ol className="agent-subagent-list">
        {agents.map((agent) => (
          <li key={agent.id} className="agent-subagent">
            <Disclosure
              label={
                <span className="agent-subagent-label">
                  <span aria-hidden="true">{mark}</span>
                  <span>{agent.title}</span>
                  <span className="agent-subagent-status">
                    {!connected &&
                    ["running", "busy", "pendingInit"].includes(agent.status)
                      ? t("状态待更新")
                      : (states[agent.status] ?? agent.status)}
                  </span>
                  {agent.duration !== undefined && (
                    <span>{workTime(0, agent.duration)}</span>
                  )}
                </span>
              }
            >
              <div className="agent-subagent-detail">
                {agent.detail && <p>{agent.detail}</p>}
                {agent.steps.length > 0 && (
                  <ol className="agent-work-steps">
                    {agent.steps.map((item) => (
                      <WorkEntry
                        key={item.id}
                        item={item}
                        botId={botId}
                        connected={connected}
                        compact
                      />
                    ))}
                  </ol>
                )}
                {!agent.detail && !agent.steps.length && (
                  <p>{t("尚无可显示的工作记录。")}</p>
                )}
              </div>
            </Disclosure>
          </li>
        ))}
      </ol>
    </Disclosure>
  );
}
