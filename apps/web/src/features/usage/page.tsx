import type { EngineId } from "@domos/agent/harness/types";
import { EngineMark } from "@domos/ui/avatar";
import { SegmentedControl } from "@domos/ui/choice";
import { Button } from "@domos/ui/controls";
import { Dialog } from "@domos/ui/dialog";
import { locale } from "@domos/ui/locale";
import { NumberTicker } from "@domos/ui/number-ticker";
import { ChoicePicker } from "@domos/ui/picker";
import { ScrollArea } from "@domos/ui/scroll-area";
import { t, useLocale } from "@domos/ui/use-locale";
import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowClockwise";
import { useEffect, useMemo, useState } from "react";
import { client } from "../../client.ts";
import { userError } from "../user-error.ts";
import { DailyChart } from "./charts.tsx";
import {
  compactNumber,
  type Dimension,
  dailyUsage,
  dimensions,
  engineColor,
  harnesses,
  type Metric,
  metrics,
  money,
  purposes,
  type UsagePeriod,
  type UsageRecord,
  type UsageSummary,
  usagePeriodRange,
} from "./data.ts";
import { QuotaPanel } from "./quota.tsx";
import { Breakdown, Records } from "./tables.tsx";
import "./style.css";

const periods = [
  {
    value: "month",
    get label() {
      return t("本月");
    },
  },
  {
    value: "lastMonth",
    get label() {
      return t("上月");
    },
  },
  {
    value: "days7",
    get label() {
      return t("近 7 天");
    },
  },
  {
    value: "days30",
    get label() {
      return t("近 30 天");
    },
  },
  {
    value: "days90",
    get label() {
      return t("近 90 天");
    },
  },
  {
    value: "days365",
    get label() {
      return t("近一年");
    },
  },
];
function Filter({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  useLocale();
  return (
    <span className="usage-chip" data-active={Boolean(value) || undefined}>
      <ChoicePicker
        label={label}
        size="small"
        value={value}
        onValueChange={onChange}
        items={items}
      />
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  useLocale();
  return (
    <div className="usage-kpi">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function UsageSurface() {
  useLocale();
  const [period, setPeriod] = useState<UsagePeriod>("month");
  const [harness, setHarness] = useState("");
  const [provider, setProvider] = useState("");
  const [botId, setBotId] = useState("");
  const [model, setModel] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<
    UsageSummary & {
      dimension: Dimension;
      metric: Metric;
      from: string;
      to: string;
    }
  >();
  const [rows, setRows] = useState<UsageRecord[]>([]);
  const [bots, setBots] = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [metric, setMetric] = useState<Metric>("cost");
  const [dimension, setDimension] = useState<Dimension>("model");
  const [analysisDimension, setAnalysisDimension] =
    useState<Dimension>("harness");
  const [view, setView] = useState<"cost" | "tokens" | "quota">("cost");
  const [closing, setClosing] = useState(false);
  const [panel, setPanel] = useState<
    "data" | "records" | "filters" | "analysis" | null
  >(null);
  function showPanel(next: NonNullable<typeof panel>) {
    setClosing(false);
    setPanel(next);
  }
  const summaryDimension = panel === "analysis" ? analysisDimension : dimension;
  const [expanded, setExpanded] = useState(false);
  const [drill, setDrill] = useState<{ dimension: Dimension; key: string }>();
  const range = useMemo(
    () => ({ ...usagePeriodRange(period), attempt: reload }),
    [period, reload],
  );
  const filter = useMemo(
    () => ({
      from: Date.parse(`${range.from}T00:00:00Z`),
      to: Date.parse(`${range.to}T23:59:59.999Z`),
      harness: harness || undefined,
      provider: provider || undefined,
      model: model || undefined,
      botId: botId ? Number(botId) : undefined,
    }),
    [range, harness, provider, model, botId],
  );
  useEffect(() => {
    void client.bots
      .list()
      .then(setBots)
      .catch((cause) => setError(userError(cause, t("Bot 读取失败。"))));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void client.engines
      .usageSummary(
        { ...filter, dimension: summaryDimension, metric, limit: 20 },
        {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(30_000),
          ]),
        },
      )
      .then((value) => {
        if (!controller.signal.aborted) {
          setSummary({
            ...value,
            dimension: summaryDimension,
            metric,
            from: range.from,
            to: range.to,
          });
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(userError(cause, t("用量读取失败。请重试。")));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filter, summaryDimension, metric, range.from, range.to]);
  const [reading, setReading] = useState(false);
  const recordFilter = useMemo(
    () => ({
      ...filter,
      ...(drill?.dimension === "day"
        ? {
            from: Date.parse(`${drill.key}T00:00:00Z`),
            to: Date.parse(`${drill.key}T23:59:59.999Z`),
          }
        : drill
          ? {
              [drill.dimension === "bot" ? "botId" : drill.dimension]:
                drill.dimension === "bot" ? Number(drill.key) : drill.key,
            }
          : {}),
      query: query.trim() || undefined,
    }),
    [filter, drill, query],
  );
  useEffect(() => {
    if (panel !== "records") return;
    const controller = new AbortController();
    setReading(true);
    setError("");
    void client.engines
      .usage(
        { ...recordFilter, page },
        {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(30_000),
          ]),
        },
      )
      .then((value) => {
        if (!controller.signal.aborted) {
          setRows(value.items);
          setTotal(value.total);
          setPage(value.page);
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(userError(cause, t("明细读取失败。请重试。")));
      })
      .finally(() => {
        if (!controller.signal.aborted) setReading(false);
      });
    return () => controller.abort();
  }, [recordFilter, page, panel]);
  const names = new Map(bots.map((bot) => [bot.id, bot.name]));
  const groups = (summary?.groups ?? []).map((group) => ({
    ...group,
    label:
      group.key === "other"
        ? t("其他")
        : summary?.dimension === "bot"
          ? (names.get(Number(group.key)) ?? `Bot ${group.key}`)
          : summary?.dimension === "harness"
            ? (harnesses.find((item) => item.value === group.key)?.label ??
              group.key)
            : summary?.dimension === "purpose"
              ? (purposes[group.key] ?? group.key)
              : group.key,
  }));
  const displayedMetric = summary?.metric ?? metric;
  const days = useMemo(
    () =>
      summary
        ? dailyUsage(summary, summary.metric, summary.from, summary.to)
        : [],
    [summary],
  );
  const totals = summary?.totals;
  const change = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };
  const activeFilters = [harness, provider, botId, model].filter(
    Boolean,
  ).length;
  const refresh = () => setReload((value) => value + 1);
  const clearFilters = () => {
    setHarness("");
    setProvider("");
    setBotId("");
    setModel("");
    setPage(1);
  };
  const options = (values: (string | null)[], all: string) => [
    { value: "", label: all },
    ...[...new Set(values.filter((value): value is string => value !== null))]
      .sort()
      .map((value) => ({ value, label: value })),
  ];
  const selectGroup = (key: string) => {
    if (
      !summary ||
      summary.dimension === "skill" ||
      summary.dimension === "purpose"
    )
      return;
    setDrill({ dimension: summary.dimension, key });
    setQuery("");
    setPage(1);
    showPanel("records");
  };
  const openRecords = () => {
    setDrill(undefined);
    setQuery("");
    setPage(1);
    showPanel("records");
  };
  const partial =
    summary &&
    (summary.missingUsage > 0 ||
      summary.totals.incomplete > 0 ||
      summary.totals.unpriced > 0 ||
      summary.totals.historical > 0);
  const scope = [
    harnesses.find((item) => item.value === harness)?.label,
    provider,
    names.get(Number(botId)),
    model,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <ScrollArea className="usage-surface">
      <main className="usage-page" aria-label={t("用量")} aria-busy={loading}>
        <header className="usage-head">
          <h1>{t("用量")}</h1>
          <div className="usage-head-actions">
            {view !== "quota" && (
              <ChoicePicker
                label={t("日期范围")}
                size="small"
                value={period}
                onValueChange={(value) => {
                  setPeriod(value as UsagePeriod);
                  setPage(1);
                }}
                items={periods}
              />
            )}
            <SegmentedControl
              label={t("统计指标")}
              value={view}
              onValueChange={(value) => {
                setView(value);
                if (value !== "quota") setMetric(value);
              }}
              options={[...metrics, { value: "quota", label: t("订阅额度") }]}
            />
            {view !== "quota" && (
              <>
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => showPanel("filters")}
                >
                  {t("筛选")}
                  {activeFilters ? ` · ${activeFilters}` : ""}
                </Button>
                <Button
                  size="icon-small"
                  variant="ghost"
                  aria-label={t("刷新用量")}
                  title={t("刷新用量")}
                  pending={loading}
                  onClick={refresh}
                >
                  <ArrowClockwiseIcon />
                </Button>
              </>
            )}
          </div>
        </header>
        {view === "quota" && <QuotaPanel />}
        <div className="usage-overview" hidden={view === "quota"}>
          {activeFilters > 0 && (
            <div className="usage-active-filters">
              <span>{scope}</span>
              <Button size="small" variant="ghost" onClick={clearFilters}>
                {t("清除筛选")}
              </Button>
            </div>
          )}
          {error && (
            <div className="usage-error" role="alert">
              <p>{error}</p>
              <Button size="small" variant="secondary" onClick={refresh}>
                {t("重试")}
              </Button>
            </div>
          )}
          {partial && (
            <div className="usage-completeness">
              <span>
                {t("部分用量尚不完整 ·")}
                {summary.missingUsage} {t(" 个任务未返回用量 ·")}{" "}
                {totals?.unpriced} {t("条暂无法估价")}
              </span>
              <Button
                size="small"
                variant="ghost"
                onClick={() => showPanel("data")}
              >
                {t("查看详情")}
              </Button>
            </div>
          )}
          {!summary && loading ? (
            <div
              className="usage-loading"
              role="status"
              aria-label={t("正在读取用量")}
            >
              <div className="usage-skeleton usage-skeleton-hero" />
              <div className="usage-skeleton usage-skeleton-chart" />
            </div>
          ) : (
            totals && (
              <>
                <section className="usage-hero" aria-label={t("用量总览")}>
                  <div className="usage-hero-main">
                    <strong className="usage-hero-value">
                      <NumberTicker
                        value={totals[displayedMetric]}
                        text={
                          displayedMetric === "tokens"
                            ? totals.tokens === null
                              ? "—"
                              : compactNumber(totals.tokens)
                            : money(totals.cost)
                        }
                      />
                    </strong>
                    <p className="usage-hero-meta">
                      {displayedMetric === "tokens"
                        ? t("已知完整 Token")
                        : t("已知费用 · USD")}{" "}
                      · {totals.tasks} {t("个任务")}
                    </p>
                    <ul className="usage-engines" aria-label={t("引擎用量")}>
                      {(expanded
                        ? summary.engines
                        : summary.engines.slice(0, 3)
                      ).map((engine) => (
                        <li key={engine.key}>
                          <div className="usage-engine-head">
                            <span>
                              <i
                                className="usage-series-dot"
                                style={{ background: engineColor(engine.key) }}
                                aria-hidden="true"
                              />
                              <EngineMark provider={engine.key as EngineId} />
                              {harnesses.find(
                                (item) => item.value === engine.key,
                              )?.label ?? engine.key}
                            </span>
                            <b>
                              {displayedMetric === "tokens"
                                ? engine.tokens === null
                                  ? "—"
                                  : compactNumber(engine.tokens)
                                : money(engine.cost)}
                            </b>
                          </div>
                          <small>
                            {engine.cost !== null && totals.cost
                              ? t("{0}% 已知费用 · ", [
                                  ((engine.cost / totals.cost) * 100).toFixed(
                                    1,
                                  ),
                                ])
                              : ""}
                            {engine.tokens === null
                              ? t("Token 未完整返回")
                              : `${compactNumber(engine.tokens)} Token`}
                          </small>
                        </li>
                      ))}
                    </ul>
                    {summary.engines.length > 3 && (
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={() => setExpanded(!expanded)}
                      >
                        {expanded
                          ? t("收起引擎")
                          : t("查看全部 {0} 个引擎", [summary.engines.length])}
                      </Button>
                    )}
                  </div>
                  <section className="usage-trend" aria-label={t("每日趋势")}>
                    <header className="usage-section-head">
                      <h2>
                        {t("每日")}
                        {displayedMetric === "cost" ? t("费用") : t("用量")}
                      </h2>
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={() => setDimension("day")}
                      >
                        {t("查看每日数据")}
                      </Button>
                    </header>
                    <DailyChart days={days} metric={displayedMetric} />
                  </section>
                </section>
                {totals.records === 0 && (
                  <p className="usage-muted" role="status">
                    {t("此范围还没有用量记录。")}
                  </p>
                )}
                <dl className="usage-stats">
                  {(
                    [
                      [t("总 Token"), totals.tokens],
                      [t("缓存读取"), totals.cacheRead],
                      [t("未缓存输入"), totals.input],
                      [t("缓存写入"), totals.cacheWrite],
                      [t("输出"), totals.output],
                    ] as const
                  ).map(([label, value]) => (
                    <Stat
                      key={label}
                      label={label}
                      value={value === null ? "—" : compactNumber(value)}
                    />
                  ))}
                </dl>
                <section className="usage-section" aria-label={t("用量构成")}>
                  <header className="usage-section-head">
                    <h2>{t("用量构成")}</h2>
                    <SegmentedControl
                      label={t("分组维度")}
                      value={dimension}
                      onValueChange={setDimension}
                      options={dimensions.filter((item) =>
                        ["model", "bot", "day"].includes(item.value),
                      )}
                    />
                  </header>
                  <Breakdown
                    groups={groups}
                    dimension={summary.dimension}
                    total={totals.cost}
                    onSelect={selectGroup}
                  />
                  <div className="usage-section-actions">
                    <Button size="small" variant="ghost" onClick={openRecords}>
                      {t("查看记录")}
                    </Button>
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() => showPanel("analysis")}
                    >
                      {t("更多分析")}
                    </Button>
                    <Button
                      size="small"
                      variant="ghost"
                      onClick={() => showPanel("data")}
                    >
                      {t("数据说明")}
                    </Button>
                  </div>
                </section>
              </>
            )
          )}
        </div>
      </main>
      <Dialog
        open={panel !== null && !closing}
        onOpenChange={(open) => {
          setClosing(!open);
        }}
        onOpenChangeComplete={(open) => {
          if (!open) {
            setPanel(null);
            setClosing(false);
          }
        }}
        title={
          panel === "filters"
            ? t("筛选用量")
            : panel === "records"
              ? t("用量记录")
              : panel === "analysis"
                ? t("更多分析")
                : t("数据说明")
        }
        className="usage-dialog"
      >
        {panel === "filters" && (
          <fieldset className="usage-filters" aria-label={t("筛选用量")}>
            <Filter
              label="Harness"
              value={harness}
              onChange={change(setHarness)}
              items={[{ value: "", label: t("全部引擎") }, ...harnesses]}
            />
            <Filter
              label="Provider"
              value={provider}
              onChange={change(setProvider)}
              items={options(
                (summary?.options ?? []).map((row) => row.provider),
                t("全部 Provider"),
              )}
            />
            <Filter
              label="Bot"
              value={botId}
              onChange={change(setBotId)}
              items={[
                { value: "", label: t("全部 Bot") },
                ...bots.map((bot) => ({
                  value: String(bot.id),
                  label: bot.name,
                })),
              ]}
            />
            <Filter
              label={t("用量模型")}
              value={model}
              onChange={change(setModel)}
              items={options(
                (summary?.options ?? []).map((row) => row.model),
                t("全部模型"),
              )}
            />
            <Button size="small" variant="ghost" onClick={clearFilters}>
              {t("清除筛选")}
            </Button>
          </fieldset>
        )}
        {panel === "data" && summary && (
          <section className="usage-data">
            <p>
              {t(
                "费用为引擎报告金额或标准 API 等值估算，不代表订阅扣款。原生零值不代表免费。未知值不计为零。",
              )}
            </p>
            <p>
              {summary.missingUsage} {t(" 个任务未返回用量 ·")}{" "}
              {summary.totals.incomplete} {t(" 条 Token 字段不完整 ·")}{" "}
              {summary.totals.unpriced} {t(" 条暂无法估价 ·")}{" "}
              {summary.totals.historical} {t("条历史口径待核对。")}
            </p>
            <p>
              {summary.totals.estimated} {t(" 条价格估算 · ")}
              {summary.totals.snapshots}{" "}
              {t(
                "条会话累计快照。会话累计快照不计入任务总额。逐条计价依据见用量记录。",
              )}
            </p>
            <p>
              {t("统计范围：")}
              {range.from} {t(" 至 ")}
              {range.to} · UTC · {scope || t("全部 Bot")}
            </p>
            <p>
              {t("采集起点：")}
              {summary.startedAt === null
                ? t("未知")
                : new Date(summary.startedAt).toLocaleString(locale.language())}
              <br />
              {t("最新记录：")}
              {summary.updatedAt === null
                ? t("未知")
                : new Date(summary.updatedAt).toLocaleString(locale.language())}
            </p>
            <ul>
              {harnesses.map((item) => {
                const row = summary.coverage.find(
                  (row) => row.harness === item.value,
                );
                return (
                  <li key={item.value}>
                    {item.label}：{row?.tasks ?? 0} {t("个任务，")}
                    {row?.missingUsage ?? 0} {t("个未返回用量")}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {panel === "analysis" && totals && (
          <>
            <ChoicePicker
              label={t("分析维度")}
              value={analysisDimension}
              onValueChange={(value) =>
                setAnalysisDimension(value as Dimension)
              }
              items={dimensions.filter(
                (item) => !["model", "bot", "day"].includes(item.value),
              )}
            />
            {analysisDimension === "skill" && (
              <p className="usage-muted">
                {t(
                  "按任务中的 skill_read 调用关联。同一任务可关联多个技能，分组不可相加，不代表技能独立收费。",
                )}
              </p>
            )}
            <Breakdown
              groups={groups}
              dimension={summary.dimension}
              total={totals.cost}
              onSelect={selectGroup}
            />
          </>
        )}
        {panel === "records" && (
          <>
            <div className="usage-section-head">
              <p className="usage-muted">
                {drill
                  ? `${dimensions.find((item) => item.value === drill.dimension)?.label}：${drill.dimension === "bot" ? (names.get(Number(drill.key)) ?? drill.key) : drill.key}`
                  : t("当前范围全部记录")}
              </p>
              <Button
                size="small"
                variant="secondary"
                onClick={() => {
                  const params = new URLSearchParams();
                  for (const [key, value] of Object.entries(recordFilter))
                    if (value !== undefined) params.set(key, String(value));
                  const link = document.createElement("a");
                  link.href = `/usage/export.csv?${params}`;
                  link.download = "domos-usage.csv";
                  link.click();
                }}
              >
                {t("导出筛选记录")}
              </Button>
            </div>
            {error && (
              <div role="alert">
                {error}
                <Button size="small" variant="ghost" onClick={refresh}>
                  {t("重试")}
                </Button>
              </div>
            )}
            <Records
              rows={rows}
              names={names}
              query={query}
              onQuery={change(setQuery)}
              page={page}
              total={total}
              onPage={setPage}
              loading={reading}
            />
          </>
        )}
      </Dialog>
    </ScrollArea>
  );
}
