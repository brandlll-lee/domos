import { BOT_NAME_LENGTH, WORK_TEXT_LENGTH } from "@domos/agent/work/limits";
import { Button, Switch } from "@domos/ui/controls";
import { ConfirmDialog } from "@domos/ui/dialog";
import { Checkbox, TextField } from "@domos/ui/field";
import { locale } from "@domos/ui/locale";
import { ActionMenu } from "@domos/ui/menu";
import { PanelHeader } from "@domos/ui/panel";
import { ChoicePicker } from "@domos/ui/picker";
import { ScrollArea } from "@domos/ui/scroll-area";
import { SettingRow } from "@domos/ui/setting-row";
import { Tabs } from "@domos/ui/tabs";
import { t, useLocale } from "@domos/ui/use-locale";
import { type ComponentProps, useLayoutEffect, useRef, useState } from "react";
import { client } from "../../../client.ts";
import type { useChat } from "../../chat/use-chat.ts";
import { WorkPanel } from "../../chat/work.tsx";
import {
  type Schedule,
  ScheduleEditor,
  scheduleSummary,
} from "./schedule-editor.tsx";
import type { PanelEditor } from "./types.ts";
import type { WorkAction, WorkData } from "./use-bot-work.ts";
import "./routines.css";

type Routine = WorkData["routines"]["items"][number];
const runLabels = {
  get queued() {
    return t("排队中");
  },
  get running() {
    return t("执行中");
  },
  get waiting_answer() {
    return t("等待回答");
  },
  get waiting_approval() {
    return t("等待审批");
  },
  get done() {
    return t("已完成");
  },
  get failed() {
    return t("失败");
  },
  get stopped() {
    return t("已停止");
  },
};

export function RoutinesPanel({
  botId,
  data,
  skills,
  action,
  editor,
  onEditorChange,
  chat,
  author,
  onDetailChange,
  onClose,
  onBack,
}: {
  chat: ReturnType<typeof useChat>;
  botId: number;
  data: WorkData["routines"];
  skills: WorkData["skills"];
  action: WorkAction;
  editor: Extract<PanelEditor, { view: "routines" }> | null;
  onEditorChange: (editor: PanelEditor | null) => void;
  author: ComponentProps<typeof WorkPanel>["author"];
  onDetailChange: (open: boolean) => void;
  onClose: () => void;
  onBack: () => void;
}) {
  useLocale();
  const [tab, setTab] = useState("tasks");
  const [selectedId, setSelectedId] = useState<string>();
  const [selectedRun, setSelectedRun] = useState<string>();
  const [notice, setNotice] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLButtonElement>(null);
  const reading = useRef(0);
  useLayoutEffect(() => {
    if (selectedRun || !source.current) return;
    if (viewport.current) viewport.current.scrollTop = reading.current;
    source.current.focus({ preventScroll: true });
  }, [selectedRun]);
  const [deleting, setDeleting] = useState<Routine | null>(null);
  const runs = [...data.runs].reverse();
  const selected = runs.find((run) => run.turnId === selectedRun);
  const routine = data.items.find((item) => item.id === selectedId);
  const edit = (routine: Routine | null) => {
    action.clear();
    onEditorChange({ view: "routines", routine, token: crypto.randomUUID() });
  };
  const trial = (routine: Routine) =>
    void action.run(
      ["routines.test", routine.id],
      (requestId) =>
        client.work.routines.test({ botId, id: routine.id, requestId }),
      () => {
        setTab("runs");
        setSelectedId(undefined);
      },
    );
  return (
    <>
      {!selectedRun && (
        <PanelHeader
          title={
            editor
              ? editor.routine
                ? t("编辑任务")
                : t("新建任务")
              : routine
                ? t("任务详情")
                : t("定时任务")
          }
          onClose={onClose}
          onBack={() => {
            if (editor) onEditorChange(null);
            else if (routine) setSelectedId(undefined);
            else onBack();
          }}
        />
      )}
      {!editor && !routine && !selectedRun && (
        <div className="routine-toolbar">
          <Tabs.Root value={tab} onValueChange={setTab}>
            <Tabs.List
              className="navigation-tabs profile-source-tabs"
              aria-label={t("定时页面")}
            >
              <Tabs.Tab className="navigation-tab" value="tasks">
                {t("任务")}
              </Tabs.Tab>
              <Tabs.Tab className="navigation-tab" value="runs">
                {t("运行记录")}
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.Root>
          <Button
            size="small"
            onClick={() => edit(null)}
            disabled={action.busy}
          >
            {t("新建任务")}
          </Button>
        </div>
      )}
      <ScrollArea
        hidden={Boolean(selectedRun)}
        viewportRef={viewport}
        className="detail-scroll"
        viewportClassName="detail-content"
      >
        <section className="detail-page" aria-label={t("定时任务")}>
          {notice && (
            <p className="detail-note" role="status">
              {notice}
            </p>
          )}
          {editor ? (
            <RoutineEditor
              key={editor.token}
              botId={botId}
              routine={editor.routine}
              skills={skills}
              action={action}
              onSaved={() => {
                onEditorChange(null);
                setNotice(t("已保存，任务处于暂停状态。"));
              }}
            />
          ) : routine ? (
            <div className="routine-detail">
              <h3>{routine.title}</h3>
              <p className="routine-instructions">{routine.instructions}</p>
              <SettingRow title={t("执行安排")}>
                <span>
                  {scheduleSummary(routine.schedule)} ·{" "}
                  {routine.schedule.timeZone}
                </span>
              </SettingRow>
              <SettingRow title={t("通知")}>
                <span>
                  {routine.delivery === "conditional"
                    ? routine.condition
                    : t("每次发送结果")}
                </span>
              </SettingRow>
              <p className="detail-note">
                {routine.enabled ? t("已启用") : t("已暂停")}{" "}
                {t("· 试跑会立即执行任务。")}
              </p>
              <div className="form-actions">
                <Button
                  variant="secondary"
                  disabled={action.busy}
                  onClick={() => edit(routine)}
                >
                  {t("编辑")}
                </Button>
                <Button disabled={action.busy} onClick={() => trial(routine)}>
                  {t("试跑一次")}
                </Button>
                <ActionMenu
                  label={t("{0}的操作", [routine.title])}
                  disabled={action.busy}
                  items={[
                    {
                      label: t("删除"),
                      tone: "danger",
                      onSelect: () => setDeleting(routine),
                    },
                  ]}
                />
              </div>
            </div>
          ) : tab === "tasks" ? (
            data.items.length ? (
              <ul className="routine-list">
                {data.items.map((routine) => (
                  <li key={routine.id} className="routine-task">
                    <button
                      type="button"
                      className="routine-task-open"
                      onClick={() => setSelectedId(routine.id)}
                    >
                      <strong>{routine.title}</strong>
                      <span>
                        {scheduleSummary(routine.schedule)} ·{" "}
                        {routine.enabled ? t("已启用") : t("已暂停")}
                      </span>
                      {routine.nextAt && (
                        <small>
                          {t("下次：")}
                          {new Date(routine.nextAt).toLocaleString(
                            locale.language(),
                          )}
                        </small>
                      )}
                    </button>
                    <Switch
                      label={t("启用 {0}", [routine.title])}
                      checked={routine.enabled}
                      disabled={action.busy}
                      onCheckedChange={(enabled) =>
                        void action.run(
                          [
                            "routines.enable",
                            routine.id,
                            routine.revision,
                            enabled,
                          ],
                          (requestId) =>
                            client.work.routines.enable({
                              botId,
                              id: routine.id,
                              enabled,
                              revision: routine.revision,
                              requestId,
                            }),
                        )
                      }
                    />
                    <ActionMenu
                      label={t("{0}的操作", [routine.title])}
                      disabled={action.busy}
                      items={[
                        { label: t("试跑"), onSelect: () => trial(routine) },
                        { label: t("编辑"), onSelect: () => edit(routine) },
                        {
                          label: t("删除"),
                          tone: "danger",
                          onSelect: () => setDeleting(routine),
                        },
                      ]}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="detail-empty">{t("暂无定时任务")}</p>
            )
          ) : runs.length ? (
            <ul className="run-list">
              {runs.map((run) => (
                <li key={run.id} data-state={run.status}>
                  <Button
                    variant="ghost"
                    className="routine-run"
                    disabled={!run.turnId}
                    aria-label={t("查看工作记录：{0}", [run.title])}
                    onClick={(event) => {
                      source.current = event.currentTarget;
                      reading.current = viewport.current?.scrollTop ?? 0;
                      setSelectedRun(run.turnId);
                    }}
                  >
                    <span className="routine-run-copy">
                      <strong>{run.title}</strong>
                      <span className="item-note">
                        {new Date(run.firedAt).toLocaleString(
                          locale.language(),
                        )}
                        {run.activeMs !== undefined &&
                          t(" · 执行 {0} 秒", [
                            (run.activeMs / 1000).toFixed(1),
                          ])}
                      </span>
                    </span>
                    <span className="routine-run-status">
                      {run.status === "done" && run.delivery === "conditional"
                        ? run.delivered
                          ? t("已交付")
                          : t("静默完成")
                        : runLabels[run.status]}
                    </span>
                  </Button>
                  {run.error && (
                    <p className="alert" role="status">
                      {run.error}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="detail-empty">{t("还没有运行记录。")}</p>
          )}
        </section>
      </ScrollArea>
      {editor && (
        <footer className="detail-footer form-actions">
          <Button
            variant="ghost"
            disabled={action.busy}
            onClick={() => onEditorChange(null)}
          >
            {t("取消")}
          </Button>
          <Button type="submit" form={`routine-${botId}`} pending={action.busy}>
            {t("保存并暂停")}
          </Button>
        </footer>
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("删除这个定时任务？")}
        description={t("已开始的工作仍会完成。")}
        onConfirm={() => {
          const routine = deleting;
          setDeleting(null);
          if (routine)
            void action.run(
              ["routines.delete", routine.id, routine.revision],
              () =>
                client.work.routines.delete({
                  botId,
                  id: routine.id,
                  revision: routine.revision,
                }),
              () => {
                setSelectedId(undefined);
                onEditorChange(null);
              },
            );
        }}
      />
      {selectedRun && (
        <WorkPanel
          {...chat}
          author={author}
          onDetailChange={onDetailChange}
          onClose={onClose}
          botId={botId}
          selectedRun={selectedRun}
          onRunClose={() => setSelectedRun(undefined)}
          runDetails={
            selected && (
              <dl className="approval-fields">
                <div>
                  <dt>{t("执行方式")}</dt>
                  <dd>{selected.mode === "test" ? t("试跑") : t("定时")}</dd>
                </div>
                <div>
                  <dt>{t("计划时间")}</dt>
                  <dd>
                    {new Date(selected.scheduledAt).toLocaleString(
                      locale.language(),
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("触发时间")}</dt>
                  <dd>
                    {new Date(selected.firedAt).toLocaleString(
                      locale.language(),
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("耗时")}</dt>
                  <dd>
                    {t("执行")}
                    {((selected.activeMs ?? 0) / 1000).toFixed(1)}{" "}
                    {t("秒 · 等人")}
                    {((selected.waitingMs ?? 0) / 1000).toFixed(1)} {t("秒")}
                  </dd>
                </div>
                <div>
                  <dt>{t("执行期限")}</dt>
                  <dd>
                    {Math.round((selected.executionMs ?? 900_000) / 60_000)}{" "}
                    {t("分钟")}
                  </dd>
                </div>
                {selected.coalesced && (
                  <div>
                    <dt>{t("错过的周期")}</dt>
                    <dd>{t("已合并为本次执行")}</dd>
                  </div>
                )}
              </dl>
            )
          }
        />
      )}
    </>
  );
}
function RoutineEditor({
  botId,
  routine,
  skills,
  action,
  onSaved,
}: {
  botId: number;
  routine: Routine | null;
  skills: WorkData["skills"];
  action: WorkAction;
  onSaved: () => void;
}) {
  useLocale();
  const [id] = useState(() => routine?.id ?? crypto.randomUUID());
  const [title, setTitle] = useState(routine?.title ?? "");
  const [instructions, setInstructions] = useState(routine?.instructions ?? "");
  const [schedule, setSchedule] = useState<Schedule>(
    routine?.schedule ?? {
      type: "cron",
      expression: "0 8 * * *",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  );
  const [minutes, setMinutes] = useState(
    String((routine?.executionMs ?? 900_000) / 60_000),
  );
  const [delivery, setDelivery] = useState<"always" | "conditional">(
    routine?.delivery ?? "always",
  );
  const [condition, setCondition] = useState(routine?.condition ?? "");
  const [skillIds, setSkillIds] = useState(routine?.skillIds ?? []);
  return (
    <form
      id={`routine-${botId}`}
      className="bot-form"
      aria-busy={action.busy}
      onSubmit={(event) => {
        event.preventDefault();
        const input = {
          botId,
          id,
          revision: routine?.revision ?? 0,
          title,
          instructions,
          delivery,
          condition: delivery === "conditional" ? condition : undefined,
          schedule,
          skillIds,
          executionMs: Math.round(Number(minutes) * 60_000),
        };
        void action.run(
          ["routines.save", input],
          (requestId) => client.work.routines.save({ ...input, requestId }),
          onSaved,
        );
      }}
    >
      <fieldset className="bot-fields" disabled={action.busy}>
        <TextField
          label={t("任务名称")}
          value={title}
          onValueChange={setTitle}
          required
          maxLength={BOT_NAME_LENGTH}
        />
        <TextField
          label={t("工作要求")}
          value={instructions}
          onValueChange={setInstructions}
          multiline
          required
          maxLength={WORK_TEXT_LENGTH}
        />
        <ScheduleEditor value={schedule} onChange={setSchedule} />
        <section className="settings-group" aria-label={t("交付设置")}>
          <div className="settings-card">
            <SettingRow title={t("交付方式")}>
              <ChoicePicker
                label={t("交付方式")}
                value={delivery}
                onValueChange={(value) => setDelivery(value as typeof delivery)}
                items={[
                  { value: "always", label: t("每次交付") },
                  { value: "conditional", label: t("满足条件才通知") },
                ]}
              />
            </SettingRow>
            <SettingRow
              title={t("执行期限")}
              description={t("分钟，不含等待回答或审批的时间")}
            >
              <input
                className="field-control"
                aria-label={t("执行期限")}
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
                required
              />
            </SettingRow>
          </div>
          {delivery === "conditional" && (
            <TextField
              label={t("通知条件")}
              value={condition}
              onValueChange={setCondition}
              required
              maxLength={WORK_TEXT_LENGTH}
            />
          )}
        </section>
        {skills
          .filter((skill) => skill.enabledBots.includes(botId))
          .map((skill) => (
            <Checkbox
              key={skill.id}
              label={skill.name}
              checked={skillIds.includes(skill.id)}
              disabled={action.busy}
              onCheckedChange={(checked) =>
                setSkillIds(
                  checked
                    ? [...skillIds, skill.id]
                    : skillIds.filter((id) => id !== skill.id),
                )
              }
            />
          ))}
      </fieldset>
    </form>
  );
}
