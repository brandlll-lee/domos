import type { Bot } from "@domos/agent/bots";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { useBots as ProductBots } from "../../../web/src/features/bots/use-bots.ts";
import { receiveModelActivity } from "../../../web/src/features/models/model-state.ts";
import {
  saveWorkspaceView,
  workspaceView,
} from "../../../web/src/features/shell/workspace-state.ts";
import { directory, observePreview } from "./client.ts";
import { teams as allTeams } from "./data.ts";

export const selectBot = (bot: Bot) => {
  location.hash = `bot/${bot.id}`;
};

function subscribeLocation(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

export function useBots(): ReturnType<typeof ProductBots> {
  const [store] = useState(() => observePreview(directory));
  const current = useSyncExternalStore(store.subscribe, store.snapshot);
  const [teams, setTeams] = useState(allTeams);
  const [computers, updateComputers] = useState<
    ReturnType<typeof ProductBots>["computers"]
  >({
    items: current.computers,
    defaultId: current.defaultComputerId,
    bindings: current.bindings,
  });
  const hash = useSyncExternalStore(
    subscribeLocation,
    () => location.hash || workspaceView().contact || "",
  );
  const match = /^#bot\/(\d+)(?:\/(\d+))?$/.exec(hash);
  const selectedTeam = teams.find((team) => hash === `#team/${team.id}`);
  const selected =
    current.items.find(
      (bot) => bot.id === (selectedTeam?.owner ?? Number(match?.[1])),
    ) ?? current.items[0];
  const requested = Number(
    match?.[2] ??
      workspaceView().conversations[String(selected?.id)] ??
      selected?.id,
  );
  const conversation = selected?.conversations?.find(
    (item) => item.id === requested && (!item.archived || Boolean(match?.[2])),
  );
  const conversationId = selectedTeam
    ? selected?.id
    : (conversation?.id ?? selected?.id);
  useEffect(() => {
    for (const bot of current.items) {
      receiveModelActivity(bot.id, bot.busy);
      for (const item of bot.conversations ?? [])
        receiveModelActivity(item.id, item.status === "working");
    }
  }, [current]);
  useEffect(() => {
    if (/^#(?:bot\/\d+(?:\/\d+)?|team\/.+)$/.test(hash))
      saveWorkspaceView({ contact: hash });
    if (selected && conversationId !== undefined && !selectedTeam)
      saveWorkspaceView({ conversations: { [selected.id]: conversationId } });
  }, [hash, selected, selectedTeam, conversationId]);
  return {
    conversationId,
    conversation,
    items: current.items,
    teams,
    setTeams,
    selectedTeam,
    selected,
    error: null,
    connected: true,
    computers,
    updateComputers,
  };
}
