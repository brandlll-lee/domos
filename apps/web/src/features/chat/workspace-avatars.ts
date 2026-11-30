import type { Bot, BotPresence } from "@domos/agent/bots";
import type { Team } from "@domos/agent/teams";
import {
  avatarImageStatus,
  characterImages,
  characterPickerImages,
  prepareAvatarImages,
  retryAvatarImages,
  useAvatarImages,
} from "@domos/ui/avatar";
import { characterIdentity } from "@domos/ui/characters";
import { metrics } from "@domos/ui/tokens";
import { t, useLocale } from "@domos/ui/use-locale";
import { useEffect, useMemo } from "react";
import { useCharacters } from "../bots/character-state.ts";
import { useErrorNotice } from "../notices.tsx";

export function useWorkspaceAvatars(
  selected: Bot | undefined,
  items: BotPresence[],
  teams: Team[],
  selectedTeam: Team | undefined,
) {
  useLocale();
  const { bodies, covers } = useMemo(() => {
    if (!selected) return { bodies: [], covers: [] };
    const rem = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize,
    );
    const rows = Math.ceil(
      window.innerHeight / (rem * Number.parseFloat(metrics["contact-height"])),
    );
    const members = new Set([
      ...(selectedTeam?.members ?? []),
      ...teams
        .slice(0, Math.max(0, rows - items.length))
        .flatMap((team) => team.members),
    ]);
    const visible = [
      selected,
      ...items.filter((bot, index) => index < rows || members.has(bot.id)),
    ];
    const bodies = new Set(
      visible.flatMap((bot) =>
        characterImages(characterIdentity(bot.avatar).shape, true),
      ),
    );
    return {
      bodies: [...bodies],
      covers: [
        ...new Set(
          visible.flatMap((bot) =>
            bot.avatarMedia
              ? [bot.avatarMedia.thumbnail ?? bot.avatarMedia.cover]
              : [],
          ),
        ),
      ],
    };
  }, [selected, items, teams, selectedTeam]);
  const bodyStatus = useAvatarImages(bodies);
  useAvatarImages(covers);
  useCharacters(selected?.id, bodyStatus === "ready" && !!selected);
  useEffect(() => {
    if (selected && bodyStatus === "ready")
      void prepareAvatarImages(characterPickerImages);
  }, [selected, bodyStatus]);
  useErrorNotice(
    bodyStatus === "failed" ? t("头像暂时无法读取") : undefined,
    () => {
      void retryAvatarImages(bodies);
    },
  );
  const failedCover = covers.find((url) => avatarImageStatus(url) === "failed");
  useErrorNotice(
    failedCover ? t("自定义头像读取失败，已显示内置角色。") : undefined,
    () => {
      if (failedCover) retryAvatarImages([failedCover]);
    },
  );
}
