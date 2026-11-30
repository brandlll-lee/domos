import { EngineMark } from "@domos/ui/avatar";
import { SearchField } from "@domos/ui/field";
import { locale } from "@domos/ui/locale";
import { Pagination } from "@domos/ui/pagination";
import { t, useLocale } from "@domos/ui/use-locale";
import {
  compactNumber,
  type Dimension,
  harnesses,
  money,
  purposes,
  recordTime,
  type UsageGroup,
  type UsageRecord,
} from "./data.ts";

const count = (value: number | null) =>
  value === null ? t("未提供") : value.toLocaleString(locale.language());
const harnessLabel = (id: string) =>
  harnesses.find((item) => item.value === id)?.label ?? id;

export function Breakdown({
  groups,
  dimension,
  total,
  onSelect,
}: {
  groups: UsageGroup[];
  dimension: Dimension;
  total: number | null;
  onSelect: (key: string) => void;
}) {
  useLocale();
  return (
    <div className="usage-table-scroll">
      <table className="usage-table" aria-label={t("用量构成")}>
        <thead>
          <tr>
            <th scope="col">
              {dimension === "bot"
                ? "Bot"
                : dimension === "day"
                  ? t("日期")
                  : dimension === "model"
                    ? t("模型")
                    : t("名称")}
            </th>
            <th scope="col">{t("费用")}</th>
            <th scope="col">Token</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.key}>
              <th scope="row">
                {group.key === "other" ||
                dimension === "skill" ||
                dimension === "purpose" ? (
                  group.label
                ) : (
                  <button
                    type="button"
                    className="usage-row-link"
                    title={group.label}
                    onClick={() => onSelect(group.key)}
                  >
                    {group.label}
                  </button>
                )}
              </th>
              <td
                title={
                  total && group.cost !== null
                    ? t("占已知费用 {0}%", [
                        ((group.cost / total) * 100).toFixed(1),
                      ])
                    : undefined
                }
              >
                {money(group.cost)}
              </td>
              <td>
                {group.tokens === null ? "—" : compactNumber(group.tokens)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Records({
  rows,
  names,
  query,
  onQuery,
  page,
  total,
  onPage,
  loading,
}: {
  rows: UsageRecord[];
  names: Map<number, string>;
  query: string;
  onQuery: (query: string) => void;
  page: number;
  total: number;
  onPage: (page: number) => void;
  loading: boolean;
}) {
  useLocale();
  return (
    <>
      <div className="usage-search">
        <SearchField
          aria-label={t("搜索用量记录")}
          placeholder={t("搜索 Bot、模型或来源")}
          spellCheck={false}
          maxLength={200}
          value={query}
          onValueChange={onQuery}
        />
        <span aria-live="polite">
          {total} {t(" 条")}
        </span>
      </div>
      {rows.length ? (
        <div className="usage-table-scroll">
          <table
            className="usage-table usage-records"
            aria-label={t("用量明细")}
          >
            <thead>
              <tr>
                <th scope="col">{t("时间 · UTC")}</th>
                <th scope="col">Bot</th>
                <th scope="col">Harness</th>
                <th scope="col">{t("模型")}</th>
                <th scope="col" className="usage-cell-value">
                  {t("未缓存输入")}
                </th>
                <th scope="col" className="usage-cell-value">
                  {t("输出")}
                </th>
                <th scope="col" className="usage-cell-value">
                  {t("缓存读 / 写")}
                </th>
                <th scope="col" className="usage-cell-value">
                  {t("成本")}
                </th>
                <th scope="col">{t("记录依据")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={`${row.taskId}:${row.id}`}
                  title={`${row.taskId} · ${row.sessionId ?? t("会话未提供")} · ${row.source}`}
                >
                  <td className="usage-time">{recordTime(row.timestamp)}</td>
                  <th scope="row">
                    <span className="usage-truncate">
                      {names.get(row.botId) ?? `Bot ${row.botId}`}
                    </span>
                  </th>
                  <td>
                    <span className="usage-harness">
                      <EngineMark provider={row.harness} />
                      <span>
                        {harnessLabel(row.harness)}
                        <small>{row.provider ?? t("未提供")}</small>
                      </span>
                    </span>
                  </td>
                  <td title={row.model ?? t("未提供")}>
                    <span className="usage-truncate usage-mono">
                      {row.model ?? t("未提供")}
                    </span>
                  </td>
                  <td className="usage-cell-value">{count(row.input)}</td>
                  <td className="usage-cell-value">{count(row.output)}</td>
                  <td className="usage-cell-value">
                    {count(row.cacheRead)} / {count(row.cacheWrite)}
                  </td>
                  <td className="usage-cell-value">
                    {money(row.costUsd, true)}
                    <small
                      title={[row.costSource ?? row.source, row.costVersion]
                        .filter(Boolean)
                        .join(" · ")}
                    >
                      {row.costScope === "session"
                        ? t("会话累计")
                        : row.costUsd === null
                          ? (row.pricingReason ?? t("缺少原生金额或价格依据"))
                          : row.costBasis === "estimated"
                            ? t("价格估算")
                            : t("引擎报告")}
                    </small>
                  </td>
                  <td>
                    <details className="usage-evidence">
                      <summary>
                        {purposes[row.purpose ?? ""] ?? t("任务")} {t("· 来源")}
                      </summary>
                      <dl>
                        <dt>{t("任务")}</dt>
                        <dd>{row.taskId}</dd>
                        <dt>{t("会话")}</dt>
                        <dd>{row.sessionId ?? t("未返回")}</dd>
                        <dt>{t("采集来源")}</dt>
                        <dd>{row.source}</dd>
                        <dt>{t("计价依据")}</dt>
                        <dd>
                          {row.costSource ?? row.pricingReason ?? t("未提供")}
                        </dd>
                        <dt>{t("价格版本")}</dt>
                        <dd>{row.costVersion ?? t("未提供")}</dd>
                        {row.nativeTokens ? (
                          <>
                            <dt>{t("原生计数")}</dt>
                            <dd>{JSON.stringify(row.nativeTokens)}</dd>
                          </>
                        ) : null}
                      </dl>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="usage-muted" role="status">
          {t("没有匹配的记录。")}
        </p>
      )}
      <Pagination
        label={t("用量翻页")}
        page={page}
        pageSize={50}
        total={total}
        onPage={onPage}
        disabled={loading}
      />
    </>
  );
}
