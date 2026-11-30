import type { Bot } from "@domos/agent/bots";
import { BotAvatar } from "@domos/ui/avatar";
import { characterIdentity } from "@domos/ui/characters";
import { UnreadBadge } from "@domos/ui/unread-badge";
import { t, useLocale } from "@domos/ui/use-locale";
import type { CSSProperties } from "react";
import { createContext } from "react";
import type { WorkActivity } from "./activity-state.ts";
export const TeamMembers = createContext<
  { id: number; name: string; avatar: string }[]
>([]);
export function BotPicker({
  bots,
  query = "",
  onSelect,
}: {
  bots: Bot[];
  query?: string;
  onSelect: (bot: Bot) => void;
}) {
  useLocale();
  const matches = bots.filter((bot) =>
    bot.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  return (
    <div className="composer-picker-list">
      {matches.length ? (
        matches.map((bot) => (
          <button
            key={bot.id}
            type="button"
            className="composer-picker-row"
            onClick={() => onSelect(bot)}
          >
            <BotReference bot={{ ...bot, botId: bot.id }} />
          </button>
        ))
      ) : (
        <p className="composer-picker-state">{t("没有可选 Bot。")}</p>
      )}
    </div>
  );
}
export function BotReference({
  bot,
}: {
  bot: { botId: number; name: string; avatar: string };
}) {
  useLocale();
  return (
    <span
      className="bot-reference"
      data-bot-id={bot.botId}
      style={
        { "--bot-color": characterIdentity(bot.avatar).color } as CSSProperties
      }
    >
      <BotAvatar botId={bot.botId} seed={bot.avatar} size="small" />
      <span>{bot.name}</span>
    </span>
  );
}
export function TeamAvatar({
  members,
  unread = 0,
  activity,
  stopping = false,
}: {
  members: { id: number; name: string; avatar: string }[];
  unread?: number;
  activity?: WorkActivity[];
  stopping?: boolean;
}) {
  useLocale();
  return (
    <span
      className="team-avatar"
      role="img"
      aria-label={members.map((bot) => bot.name).join("、")}
      style={
        {
          "--team-columns": Math.ceil(Math.sqrt(members.length)),
        } as CSSProperties
      }
    >
      {members.map((bot) => {
        const current = activity?.filter(
          (item) => (item.botId ?? item.author?.botId) === bot.id,
        );
        return (
          <span key={bot.id} title={bot.name}>
            <BotAvatar
              botId={bot.id}
              seed={bot.avatar}
              size="small"
              work={
                activity
                  ? {
                      id: current?.[0]?.id,
                      working:
                        !stopping &&
                        Boolean(current?.some((item) => item.working)),
                    }
                  : undefined
              }
            />
          </span>
        );
      })}
      <UnreadBadge count={unread} />
    </span>
  );
}
