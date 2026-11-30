import { messageText } from "@domos/agent/messages";
import type { TranscriptItem } from "@domos/agent/transcript";
import type { ChatView } from "@domos/agent/view";
import { type WorkItem, workTurns } from "./work-state.ts";

export type AgentWorkGroup = {
  id: string;
  turn: ReturnType<typeof workTurns>[number];
  items: WorkItem[];
  summary: boolean;
  after: boolean;
};

export function agentTimeline(view: ChatView, items: TranscriptItem[]) {
  const groups = new Map<string, AgentWorkGroup[]>();
  const trailing: AgentWorkGroup[] = [];
  const final = new Set<string>();
  const sources = new Map(
    [...view.messages, ...(view.draft ? [view.draft] : [])].map(
      (message, index) => [message.id, { message, index }],
    ),
  );
  for (const turn of workTurns(view)) {
    const rows = items.filter((item) => {
      const message =
        item.kind === "message" ? item.message : sources.get(item.id)?.message;
      return (
        message &&
        (!turn.sessionId ||
          !message.sessionId ||
          turn.sessionId === message.sessionId) &&
        ((message.turnId ?? message.id) === turn.id ||
          turn.run?.inputTurns?.includes(message.turnId ?? ""))
      );
    });
    if (!rows.length && !turn.active) continue;
    const replies = rows.filter(
      (item) =>
        item.kind === "message" &&
        item.message.role === "assistant" &&
        !item.message.approval &&
        !item.message.takeover &&
        !item.message.link &&
        !item.message.notice &&
        messageText(item.message).trim(),
    );
    if (!turn.active && !view.after) {
      const answer = replies.at(-1);
      if (answer) final.add(answer.id);
    }
    if (
      !turn.run &&
      !turn.active &&
      !turn.items.some((item) => item.kind !== "text")
    )
      continue;
    const steps = turn.items.filter((item) => item.kind !== "text");
    let cursor = 0;
    let summary = true;
    const add = (
      pending: WorkItem[],
      anchor: TranscriptItem | undefined,
      after: boolean,
    ) => {
      const group: AgentWorkGroup = {
        id: summary
          ? `${turn.id}:summary`
          : `${turn.id}:${pending[0]?.message.id}:${pending[0]?.id}`,
        turn,
        items: pending,
        summary,
        after,
      };
      if (anchor) {
        const key = `${anchor.kind}:${anchor.id}`;
        groups.set(key, [...(groups.get(key) ?? []), group]);
      } else trailing.push(group);
      summary = false;
    };
    for (const row of rows) {
      const boundary =
        sources.get(row.kind === "message" ? row.message.id : row.id)?.index ??
        -1;
      const pending: WorkItem[] = [];
      while (cursor < steps.length) {
        const step = steps[cursor];
        if (
          !step ||
          (sources.get(step.message.id)?.index ?? Infinity) > boundary
        )
          break;
        pending.push(step);
        cursor++;
      }
      if (
        pending.length ||
        (summary && !(row.kind === "message" && row.message.role === "user"))
      )
        add(pending, row, false);
    }
    if (cursor < steps.length || summary)
      add(steps.slice(cursor), rows.at(-1), true);
  }
  return { groups, trailing, final };
}
