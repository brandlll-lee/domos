import { t } from "@domos/ui/use-locale";
import { toolActivityLabel } from "./activity-state.ts";
import type { WorkItem } from "./work-state.ts";

const toolKinds = [
  [/browser|web|fetch|read_page|search.*internet/, "browser"],
  [
    /desktop|computer|screen|click|press_key|window|cursor|visual_region|_app|^(run_steps|zoom|set_value|type_text|scroll|drag|bring_to_front|verify_state|batch)$/,
    "computer",
  ],
  [/conversation|question|send|message/, "chat"],
  [/memory/, "memory"],
  [/search|find|grep|glob/, "search"],
  [/write|edit|patch/, "edit"],
  [/read|file|skill/, "read"],
  [/shell|exec|command|terminal|bash|powershell|codemode/, "terminal"],
  [/agent|bot|delegate/, "agent"],
] as const;

export function workPresentation(item: WorkItem): {
  kind: (typeof toolKinds)[number][1] | "thinking" | "event" | "tool";
  label: string;
} {
  if (item.kind === "thinking") return { kind: "thinking", label: t("思考") };
  if (item.kind === "event") return { kind: "event", label: item.label };
  const name = item.label.toLowerCase().replace(/^(?:mcp__domos__|domos_)/, "");
  const input = item.input ?? {};
  const label = toolActivityLabel(name, input);
  const kind =
    toolKinds.find(([pattern]) => pattern.test(name))?.[1] ??
    (input.command ? "terminal" : "tool");
  if (label !== t("正在使用工具"))
    return { kind, label: label.replace(/^正在/, "") };
  return {
    kind,
    label: kind === "terminal" ? t("运行命令") : item.label,
  };
}
