import type { BotPresence } from "@domos/agent/bots";
import type { Team } from "@domos/agent/teams";
import { BotAvatar } from "@domos/ui/avatar";
import { Button } from "@domos/ui/controls";
import { PanelGroup, PanelHeader, PanelRow } from "@domos/ui/panel";
import { ScrollArea } from "@domos/ui/scroll-area";
import { Tabs } from "@domos/ui/tabs";
import { t, useLocale } from "@domos/ui/use-locale";
import { FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { WrenchIcon } from "@phosphor-icons/react/dist/csr/Wrench";
import { useState } from "react";
import { TeamAvatar } from "./bot-reference.tsx";
import { TeamDialog } from "./team-dialog.tsx";
import type { useChat } from "./use-chat.ts";
import { WorkPanel } from "./work.tsx";

export function TeamDetails({
  team,
  members,
  chat,
  tab,
  onTabChange,
  onMember,
  onClose,
  workRun,
  onWorkRunClose,
  active,
  bots,
  onSaved,
}: {
  team: Team;
  members: BotPresence[];
  chat: ReturnType<typeof useChat>;
  tab: "team" | "work";
  onTabChange: (tab: "team" | "work") => void;
  onMember: (bot: BotPresence) => void;
  onClose: () => void;
  workRun?: string;
  onWorkRunClose?: () => void;
  active: boolean;
  bots: BotPresence[];
  onSaved: (team: Team) => void;
}) {
  useLocale();
  const [page, setPage] = useState<"root" | "members">("root");
  const [workDetail, setWorkDetail] = useState(false);
  const [editing, setEditing] = useState<boolean | "closing">(false);
  const owner = members.find((member) => member.id === team.owner);
  return (
    <aside
      id="bot-details"
      className="bot-details"
      aria-label={t("{0}的详情", [team.name])}
    >
      {!workDetail && (
        <PanelHeader
          title={page === "members" ? t("成员") : team.name}
          onBack={page !== "root" ? () => setPage("root") : undefined}
          onClose={onClose}
        />
      )}
      {page === "root" && !workDetail && (
        <div className="detail-identity">
          <div className="team-identity">
            <TeamAvatar members={members} />
            <h2>{team.name}</h2>
          </div>
          <Tabs.Root
            className="bot-tabs"
            value={tab}
            onValueChange={(value) => onTabChange(value as "team" | "work")}
          >
            <Tabs.List className="workspace-tabs" aria-label={t("团队详情")}>
              <Tabs.Tab className="navigation-tab" value="team">
                {t("团队")}
              </Tabs.Tab>
              <Tabs.Tab className="navigation-tab" value="work">
                {t("工作")}
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.Root>
        </div>
      )}
      {page === "root" && tab === "work" ? (
        active && (
          <WorkPanel
            {...chat}
            team
            botId={team.owner}
            onDetailChange={setWorkDetail}
            onClose={onClose}
            selectedRun={workRun}
            onRunClose={onWorkRunClose}
          />
        )
      ) : (
        <ScrollArea
          className="detail-scroll"
          viewportClassName="detail-content"
        >
          {page === "root" ? (
            <PanelGroup title={t("团队设置")}>
              <PanelRow
                icon={<FileTextIcon />}
                title={t("团队名称")}
                value={team.name}
                onClick={() => setEditing(true)}
              />
              <PanelRow
                icon={<UsersIcon />}
                title={t("默认负责人")}
                value={owner?.name}
                onClick={() => setEditing(true)}
              />
              <PanelRow
                icon={<FileTextIcon />}
                title={t("团队用途")}
                value={team.purpose || t("未填写")}
                onClick={() => setEditing(true)}
              />
              <PanelRow
                icon={<UsersIcon />}
                title={t("成员")}
                value={String(members.length)}
                onClick={() => setPage("members")}
              />
              <PanelRow
                icon={<WrenchIcon />}
                title={t("工作记录")}
                onClick={() => onTabChange("work")}
              />
            </PanelGroup>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setEditing(true)}>
                {t("编辑成员")}
              </Button>
              <PanelGroup title={t("成员")}>
                {members.map((member) => (
                  <PanelRow
                    key={member.id}
                    icon={
                      <BotAvatar
                        botId={member.id}
                        seed={member.avatar}
                        size="small"
                      />
                    }
                    title={member.name}
                    value={
                      member.id === team.owner ? t("默认负责人") : undefined
                    }
                    onClick={() => onMember(member)}
                  />
                ))}
              </PanelGroup>
            </>
          )}
        </ScrollArea>
      )}
      {editing && (
        <TeamDialog
          team={team}
          bots={bots}
          open={editing === true}
          onOpenChange={(open) => setEditing(open || "closing")}
          onOpenChangeComplete={(open) => {
            if (!open) setEditing(false);
          }}
          onSaved={onSaved}
        />
      )}
    </aside>
  );
}
