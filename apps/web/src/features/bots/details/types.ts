export type BotPanelView =
  | "root"
  | "identity"
  | "engine"
  | "advanced"
  | "computer"
  | "assistance"
  | "skills"
  | "routines"
  | "prompt"
  | "files"
  | "project";

import type { WorkData } from "./use-bot-work.ts";

export type PanelEditor =
  | {
      view: "skills";
      skill: WorkData["skills"][number] | null;
      content: string;
      archive?: string;
      token: string;
    }
  | {
      view: "routines";
      routine: WorkData["routines"]["items"][number] | null;
      token: string;
    };
