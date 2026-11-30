import { z } from "zod";
import { computerScope } from "../../client.ts";

const panelSchema = z.object({
  open: z.boolean(),
  tab: z.enum(["settings", "computer", "browser", "work", "file"]),
  detail: z.enum([
    "root",
    "identity",
    "engine",
    "advanced",
    "computer",
    "assistance",
    "skills",
    "routines",
    "prompt",
    "files",
    "project",
  ]),
  fileBotId: z.number().int().nonnegative().optional(),
  project: z
    .object({
      botId: z.number().int().nonnegative().optional(),
      scope: z.string().optional(),
      binding: z.number().nonnegative().optional(),
      path: z.string().optional(),
      expanded: z.array(z.string()).optional(),
      query: z.string().optional(),
      scroll: z.number().nonnegative().optional(),
      line: z.number().positive().optional(),
    })
    .optional(),
  file: z
    .object({
      id: z.string(),
      name: z.string(),
      size: z.number(),
      path: z.string(),
      mimeType: z.string().optional(),
      computerId: z.string().optional(),
      directory: z.string().optional(),
      display: z.literal("inline").optional(),
    })
    .optional(),
});
const schema = z.object({
  mode: z.enum(["im", "agent"]).optional(),
  onboardingDeferred: z.boolean().optional(),
  contact: z
    .string()
    .regex(/^#(?:bot\/\d+(?:\/\d+)?|team\/.+)$/)
    .optional(),
  conversations: z
    .record(z.string(), z.number().int().nonnegative())
    .default({}),
  expandedBots: z.record(z.string(), z.boolean()).default({}),
  panels: z.record(z.string(), panelSchema).default({}),
});
type WorkspaceView = z.infer<typeof schema>;
const key = () => `domos:workspace:v1:${computerScope}`;
export function workspaceView(): WorkspaceView {
  try {
    return schema.parse(JSON.parse(localStorage.getItem(key()) ?? "{}"));
  } catch {
    return { panels: {}, conversations: {}, expandedBots: {} };
  }
}
export function saveWorkspaceView(patch: Partial<WorkspaceView>) {
  try {
    const previous = workspaceView();
    localStorage.setItem(
      key(),
      JSON.stringify({
        ...previous,
        ...patch,
        panels: { ...previous.panels, ...patch.panels },
        conversations: { ...previous.conversations, ...patch.conversations },
        expandedBots: { ...previous.expandedBots, ...patch.expandedBots },
      }),
    );
  } catch {}
}
