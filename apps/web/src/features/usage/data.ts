import { numberFormat } from "@domos/ui/locale";
import { t } from "@domos/ui/use-locale";
import type { client } from "../../client.ts";

export function quotaReset(resetsAt: number | null, now: number) {
  if (resetsAt === null) return t("重置时间未提供");
  if (resetsAt <= now) return t("等待更新");
  const minutes = Math.ceil((resetsAt - now) / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return t("{0}后重置", [
    days
      ? t("{0} 天 {1} 小时", [days, hours])
      : hours
        ? t("{0} 小时 {1} 分钟", [hours, minutes % 60])
        : t("{0} 分钟", [minutes]),
  ]);
}

export function quotaGroups(
  windows: Awaited<ReturnType<typeof client.engines.quota>>["windows"],
) {
  const groups = new Map<
    string,
    { window: (typeof windows)[number]; label: string }[]
  >();
  for (const window of windows) {
    const split = window.name.lastIndexOf(" · ");
    const period =
      window.durationMinutes === 10080
        ? t("每周")
        : window.durationMinutes === 300
          ? t("5 小时")
          : null;
    const name = period && split > 0 ? window.name.slice(0, split) : "";
    const rows = groups.get(name) ?? [];
    rows.push({ window, label: name && period ? period : window.name });
    groups.set(name, rows);
  }
  return [...groups].map(([name, rows]) => ({ name, rows }));
}

export type UsageRecord = Awaited<
  ReturnType<typeof client.engines.usage>
>["items"][number];
export type UsageSummary = Awaited<
  ReturnType<typeof client.engines.usageSummary>
>;
export type Metric = Parameters<
  typeof client.engines.usageSummary
>[0]["metric"];
export type Dimension = Parameters<
  typeof client.engines.usageSummary
>[0]["dimension"];
export type UsagePeriod =
  | "month"
  | "lastMonth"
  | "days7"
  | "days30"
  | "days90"
  | "days365";

export const metrics = [
  {
    value: "cost",
    get label() {
      return t("费用");
    },
  },
  { value: "tokens", label: "Token" },
] as const;
export const dimensions = [
  {
    value: "model",
    get label() {
      return t("模型");
    },
  },
  { value: "provider", label: "Provider" },
  { value: "harness", label: "Harness" },
  { value: "bot", label: "Bot" },
  {
    value: "day",
    get label() {
      return t("日期");
    },
  },
  {
    value: "purpose",
    get label() {
      return t("任务用途");
    },
  },
  {
    value: "skill",
    get label() {
      return t("关联技能");
    },
  },
] as const;
export const purposes: Record<string, string> = {
  get private() {
    return t("对话");
  },
  get team() {
    return t("团队");
  },
  get delegation() {
    return t("委派");
  },
  get routine() {
    return t("例程");
  },
  get compact() {
    return t("上下文压缩");
  },
  get memory() {
    return t("记忆审阅");
  },
};
export const harnesses = [
  {
    value: "acp",
    get label() {
      return t("自定义 ACP");
    },
  },
  { value: "pi", label: "Pi" },
  { value: "codex", label: "Codex" },
  { value: "claude", label: "Claude Code" },
  { value: "opencode", label: "OpenCode" },
  { value: "grok", label: "Grok" },
  { value: "antigravity", label: "Antigravity" },
  { value: "devin", label: "Devin" },
  { value: "cursor", label: "Cursor" },
];

export const engineColor = (key: string) =>
  `var(--color-chart-${harnesses.findIndex((item) => item.value === key) + 1 || "other"})`;

export const compactNumber = (value: number) =>
  numberFormat({
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
export const money = (value: number | null, precise = false): string =>
  value === null
    ? t("暂无法估价")
    : !precise && value > 0 && value < 0.01
      ? "<US$0.01"
      : numberFormat({
          style: "currency",
          currency: "USD",
          currencyDisplay: "code",
          minimumFractionDigits: 2,
          maximumFractionDigits: precise ? 6 : 2,
        })
          .format(value)
          .replace("USD", "US$")
          .replace(/\s/g, "");
export const formatValue = (value: number | null, metric: Metric) =>
  value === null
    ? "—"
    : metric === "cost"
      ? money(value)
      : compactNumber(value);
export const formatAxis = (value: number, metric: Metric) =>
  metric === "cost"
    ? `$${numberFormat({
        notation: value >= 1000 ? "compact" : "standard",
        maximumFractionDigits: value > 0 && value < 0.01 ? 6 : 2,
      }).format(value)}`
    : compactNumber(value);

export type UsageGroup = UsageSummary["groups"][number] & { label: string };

export function dailyUsage(
  summary: Pick<
    UsageSummary,
    "days" | "engineDays" | "engines" | "missingDays" | "startedAt"
  >,
  metric: Metric,
  from: string,
  to: string,
) {
  const values = new Map(summary.days.map((row) => [row.day, row]));
  const engines = new Map<
    string,
    Map<string, UsageSummary["engineDays"][number]>
  >();
  for (const row of summary.engineDays) {
    const entries = engines.get(row.day) ?? new Map();
    entries.set(row.key, row);
    engines.set(row.day, entries);
  }
  const missing = new Set(
    summary.missingDays.map((row) => `${row.day}:${row.key}`),
  );
  const keys = [
    ...new Set([
      ...summary.engines.map(({ key }) => key),
      ...summary.missingDays.map(({ key }) => key),
    ]),
  ];
  const start =
    summary.startedAt === null
      ? null
      : new Date(summary.startedAt).toISOString().slice(0, 10);
  const days: {
    day: string;
    value: number | null;
    partial: boolean;
    engines: { key: string; value: number | null; partial: boolean }[];
  }[] = [];
  for (
    let date = Date.parse(from);
    date <= Date.parse(to);
    date += 86_400_000
  ) {
    const day = new Date(date).toISOString().slice(0, 10);
    const entries = engines.get(day);
    const empty = start !== null && day >= start ? 0 : null;
    const readings = keys.map((key) => {
      const row = entries?.get(key);
      const absent = missing.has(`${day}:${key}`);
      return {
        key,
        value: row ? row[metric] : absent ? null : empty,
        partial:
          absent ||
          Boolean(row && (metric === "cost" ? row.unpriced : row.incomplete)),
      };
    });
    const row = values.get(day);
    days.push({
      day,
      value: row
        ? row[metric]
        : readings.some((entry) => entry.value === null)
          ? null
          : empty,
      partial: readings.some((entry) => entry.partial || entry.value === null),
      engines: readings,
    });
  }
  return days;
}

export const dayLabel = (day: string) => {
  const [, month, date] = day.split("-");
  return t("{0}月{1}日", [Number(month), Number(date)]);
};
export const recordTime = (timestamp: number) => {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
};

export function usagePeriodRange(
  period: UsagePeriod,
  now = new Date(),
): { from: string; to: string } {
  const day = (date: Date) => date.toISOString().slice(0, 10);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  if (period === "month")
    return { from: day(new Date(Date.UTC(year, month, 1))), to: day(now) };
  if (period === "lastMonth")
    return {
      from: day(new Date(Date.UTC(year, month - 1, 1))),
      to: day(new Date(Date.UTC(year, month, 0))),
    };
  return {
    from: day(
      new Date(now.getTime() - (Number(period.slice(4)) - 1) * 86_400_000),
    ),
    to: day(now),
  };
}
