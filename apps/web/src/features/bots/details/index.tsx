import type { Bot } from "@domos/agent/bots";
import type { ChatView } from "@domos/agent/view";
import { Loading } from "@domos/ui/loading";
import { PanelHeader } from "@domos/ui/panel";
import { ScrollArea } from "@domos/ui/scroll-area";
import { Tabs } from "@domos/ui/tabs";
import { t, useLocale } from "@domos/ui/use-locale";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { openChatTarget } from "../../chat/attention.tsx";
import type { MessageTarget } from "../../chat/message-target.ts";
import { useChat } from "../../chat/use-chat.ts";
import { WorkPanel } from "../../chat/work.tsx";
import type { useComputer } from "../../computer/use-computer.ts";
import { ComputerWorkspace } from "../../computer/workspace.tsx";
import { FilesList } from "../../files/list.tsx";
import { ProjectPanel } from "../../files/project-panel.tsx";
import { useErrorNotice } from "../../notices.tsx";
import { prepareCharacters } from "../character-state.ts";
import { ComputerSettings } from "./computer.tsx";
import {
  BotIdentity,
  IdentityEditor,
  type IdentityEditorView,
} from "./identity.tsx";
import { MemoryDialog } from "./memory.tsx";
import { ModelSetup } from "./model.tsx";
import { PromptPanel } from "./prompt.tsx";
import { RootPanel } from "./root.tsx";
import { RoutinesPanel } from "./routines.tsx";
import { SkillsPanel } from "./skills.tsx";
import type { BotPanelView, PanelEditor } from "./types.ts";
import { useBotWork, useWorkAction } from "./use-bot-work.ts";
import "./style.css";

export type { BotPanelView } from "./types.ts";

const titles: Record<Exclude<BotPanelView, "root">, string> = {
  get project() {
    return t("项目文件");
  },
  get identity() {
    return t("编辑资料");
  },
  get engine() {
    return t("模型与账号");
  },
  get advanced() {
    return t("高级设置");
  },
  get computer() {
    return t("工作目录与权限");
  },
  get assistance() {
    return t("Jev 辅助操作");
  },
  get skills() {
    return t("技能");
  },
  get routines() {
    return t("定时任务");
  },
  get prompt() {
    return t("提示词");
  },
  get files() {
    return t("文件与媒体");
  },
};

export function BotDetails({
  bot,
  sessionBot = bot,
  active,
  view: requestedView,
  onViewChange,
  onClose,
  onBack,
  computer,
  chat,
  context,
  canManage,
  tab,
  onTabChange,
  expanded,
  onExpand,
  takeoverId,
  workRun,
  onWorkRunClose,
  onShowMessage,
}: {
  bot: Bot;
  sessionBot?: Bot;
  active: boolean;
  view: BotPanelView;
  onViewChange: (view: BotPanelView) => void;
  onClose: () => void;
  onBack?: () => void;
  computer: ReturnType<typeof useComputer>;
  chat: ReturnType<typeof useChat> & {
    model: ChatView["model"];
    busy: boolean;
  };
  context: ReactNode;
  canManage: boolean;
  tab: "bot" | "computer" | "browser" | "work";
  onTabChange: (tab: "bot" | "computer" | "browser" | "work") => void;
  expanded: boolean;
  onExpand: () => void;
  takeoverId?: string;
  workRun?: string;
  onWorkRunClose?: () => void;
  onShowMessage: (item: MessageTarget) => Promise<void>;
}) {
  useLocale();
  const [memoryOpen, setMemoryOpen] = useState(false);
  const identityView = useRef<IdentityEditorView>({
    page: "profile",
    scrollTop: 0,
  });
  const [workDetail, setWorkDetail] = useState(false);
  const [evidenceRun, setEvidenceRun] = useState<string>();
  const workActive =
    active &&
    ((requestedView === "root" && tab === "bot") ||
      requestedView === "skills" ||
      requestedView === "routines" ||
      memoryOpen);
  const work = useBotWork(
    bot.id,
    workActive,
    requestedView !== "root" || memoryOpen,
    active && requestedView === "identity",
  );
  const view =
    requestedView === "identity" && !work.profile ? "root" : requestedView;
  const current = useRef({ active, botId: bot.id, view });
  current.current = { active, botId: bot.id, view };
  useEffect(
    () => () => {
      current.current.active = false;
    },
    [],
  );
  const action = useWorkAction();
  const error =
    action.error ??
    (requestedView === "identity"
      ? work.profileError
      : workActive
        ? work.error
        : null);
  const retrySave = work.retrySave;
  useErrorNotice(
    error,
    action.error
      ? retrySave
        ? () => action.run("profile-retry", retrySave)
        : undefined
      : work.retry,
  );
  const [selection, setSelection] = useState<PanelEditor | null>(null);
  const editor = selection?.view === view ? selection : null;
  const navigate = (next: BotPanelView) => {
    setSelection(null);
    onViewChange(next);
  };
  const title = view === "root" ? bot.name : titles[view];
  let content: ReactNode = null;
  if (view === "root" && active)
    content = (
      <RootPanel
        bot={bot}
        sessionId={sessionBot.id}
        data={work.data}
        chat={chat}
        context={context}
        computer={computer}
        canManage={canManage}
        onNavigate={navigate}
        onOpenMemory={() => setMemoryOpen(true)}
      />
    );
  else if (view === "engine") content = <ModelSetup botId={sessionBot.id} />;
  else if (view === "computer" || view === "assistance")
    content = (
      <ComputerSettings
        computer={computer}
        botId={bot.id}
        configuring={view === "assistance"}
        onConfigure={() => navigate("assistance")}
      />
    );
  else if (view === "skills")
    content = work.data ? (
      <SkillsPanel
        botId={bot.id}
        items={work.data.skills}
        nativeSkills={work.data.nativeSkills}
        action={action}
        editor={editor?.view === "skills" ? editor : null}
        onEditorChange={setSelection}
      />
    ) : (
      !work.error && <Loading label={t("正在读取技能")} />
    );
  else if (view === "routines")
    content = work.data ? (
      <RoutinesPanel
        onBack={() => navigate("root")}
        botId={bot.id}
        author={{ botId: bot.id, name: bot.name, avatar: bot.avatar }}
        onDetailChange={setWorkDetail}
        onClose={onClose}
        data={work.data.routines}
        chat={chat}
        skills={work.data.skills}
        action={action}
        editor={editor?.view === "routines" ? editor : null}
        onEditorChange={setSelection}
      />
    ) : (
      !work.error && <Loading label={t("正在读取定时任务")} />
    );
  else if (view === "prompt")
    content = <PromptPanel botId={bot.id} action={action} />;
  else if (view === "files")
    content = <FilesList botId={bot.id} onShowMessage={onShowMessage} />;
  else if (view === "project" && active)
    content = (
      <ProjectPanel
        key={`${bot.id}:${computer.status?.id}:${computer.directory}:${computer.revision}`}
        botId={bot.id}
        binding={computer.revision}
      />
    );
  return (
    <aside
      tabIndex={-1}
      id="bot-details"
      className="bot-details"
      data-computer={(view === "root" && tab !== "bot") || undefined}
      aria-label={t("{0}的详情", [bot.name])}
    >
      {!workDetail && view !== "identity" && view !== "routines" && (
        <PanelHeader
          title={title}
          onBack={
            view === "root"
              ? onBack
              : () =>
                  editor
                    ? setSelection(null)
                    : navigate(view === "assistance" ? "computer" : "root")
          }
          onClose={onClose}
        />
      )}
      {view === "root" && !workDetail && (
        <div className="detail-identity">
          <BotIdentity
            bot={bot}
            profile={work.profile}
            pending={action.busy}
            onEdit={() => {
              void action.run("identity-prepare", async () => {
                await Promise.all([
                  work.prepareProfile(),
                  prepareCharacters(bot.id),
                ]);
                if (
                  current.current.active &&
                  current.current.botId === bot.id &&
                  current.current.view === "root"
                )
                  navigate("identity");
              });
            }}
          />
          <Tabs.Root
            className="bot-tabs"
            value={tab}
            onValueChange={(value) =>
              onTabChange(value as "bot" | "computer" | "browser" | "work")
            }
          >
            <Tabs.List className="workspace-tabs" aria-label={t("Bot详情")}>
              <Tabs.Tab className="navigation-tab" value="bot">
                Bot
              </Tabs.Tab>
              <Tabs.Tab className="navigation-tab" value="computer">
                {t("电脑")}
              </Tabs.Tab>
              <Tabs.Tab className="navigation-tab" value="browser">
                {t("浏览器")}
              </Tabs.Tab>
              <Tabs.Tab className="navigation-tab" value="work">
                {t("工作")}
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.Root>
        </div>
      )}
      {view === "root" &&
        tab === "work" &&
        active &&
        (sessionBot.id === bot.id ? (
          <WorkPanel
            {...chat}
            botId={bot.id}
            author={{ botId: bot.id, name: bot.name, avatar: bot.avatar }}
            onDetailChange={setWorkDetail}
            onClose={onClose}
            selectedRun={evidenceRun ?? workRun}
            onRunClose={() => {
              setEvidenceRun(undefined);
              onWorkRunClose?.();
            }}
          />
        ) : (
          <SessionWork
            key={sessionBot.id}
            botId={sessionBot.id}
            author={{ botId: bot.id, name: bot.name, avatar: bot.avatar }}
            onDetailChange={setWorkDetail}
            onClose={onClose}
            selectedRun={evidenceRun ?? workRun}
            onRunClose={() => {
              setEvidenceRun(undefined);
              onWorkRunClose?.();
            }}
          />
        ))}
      {view === "root" &&
        (tab === "computer" || tab === "browser") &&
        active && (
          <ComputerWorkspace
            takeoverId={takeoverId}
            key={`${tab}:${sessionBot.id}`}
            bot={sessionBot}
            computer={computer}
            admin={canManage}
            service={tab === "browser" ? "browser" : "desktop"}
            expanded={expanded}
            onExpand={onExpand}
            onSettings={() => navigate("computer")}
          />
        )}
      {(view === "routines" || view === "project") && content}
      {view === "identity" && work.profile && active && (
        <IdentityEditor
          profile={work.profile}
          action={action}
          view={identityView}
          onClose={onClose}
          onBack={() => {
            identityView.current = { page: "profile", scrollTop: 0 };
            navigate("root");
          }}
        />
      )}
      <ScrollArea
        hidden={
          view === "identity" ||
          view === "routines" ||
          view === "project" ||
          (view === "root" && tab !== "bot")
        }
        className="detail-scroll"
        viewportClassName="detail-content"
      >
        {view !== "identity" &&
          view !== "routines" &&
          view !== "project" &&
          (view !== "root" || tab === "bot") && (
            <div
              className="detail-view"
              key={`${view}:${editor ? "editor" : "list"}`}
            >
              {content}
            </div>
          )}
      </ScrollArea>
      <MemoryDialog
        open={memoryOpen}
        onOpenChange={setMemoryOpen}
        botId={bot.id}
        items={work.data?.memory ?? []}
        reviewEnabled={work.data?.memoryReviewEnabled ?? true}
        usage={work.data?.memoryUsage ?? { profile: 0, work: 0 }}
        action={action}
        onEvidence={async (value) => {
          if (value.messageId && value.chat !== window.location.hash.slice(1)) {
            openChatTarget({
              ...value,
              sessionId: value.conversationId,
              messageId: value.messageId,
            });
          } else if (value.turnId) {
            setEvidenceRun(value.turnId);
            onTabChange("work");
          } else if (value.messageId)
            await onShowMessage({
              messageId: value.messageId,
              cursor: value.cursor,
              sessionId: value.conversationId,
            });
          else throw new Error(t("该出处没有可定位的聊天消息。"));
        }}
      />
    </aside>
  );
}

function SessionWork({
  botId,
  selectedRun,
  onRunClose,
  ...props
}: {
  botId: number;
  selectedRun?: string;
  onRunClose?: () => void;
  author: ComponentProps<typeof WorkPanel>["author"];
  onDetailChange: (open: boolean) => void;
  onClose: () => void;
}) {
  useLocale();
  const chat = useChat(botId);
  return (
    <WorkPanel
      {...chat}
      {...props}
      botId={botId}
      selectedRun={selectedRun}
      onRunClose={onRunClose}
    />
  );
}
