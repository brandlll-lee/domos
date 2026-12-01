export const tourScenes = [
  {
    id: "agents",
    label: "你的 Agent",
    title: "熟悉的 Agent，沿用你的账号。",
    description:
      "把 Codex、Claude Code、OpenCode 等接进来。为每位 Bot 选择搭档，用你已有的账号和模型开始工作。",
    conversation: 2,
    detail: "root",
  },
  {
    id: "computers",
    label: "工作电脑",
    title: "连回工作电脑，接着做。",
    description:
      "本机、工作室电脑、服务器，在同一处切换。找到那台电脑上的 Bot、会话和文件，继续手头的工作。",
    conversation: 2,
    detail: "root",
  },
  {
    id: "execution",
    label: "执行与接管",
    title: "它来动手，你随时接手。",
    description:
      "从查网页到操作电脑，看见每一步进展。需要确认时直接回答，需要亲自操作时接过控制。",
    conversation: 2,
    detail: "root",
  },
  {
    id: "files",
    label: "文件与交付",
    title: "从一句要求，到一份成果。",
    description:
      "代码、报告、图片和音视频，留在工作里。打开文件查看细节，选一段代码，接着让 Bot 修改。",
    conversation: 2,
    detail: "project",
  },
  {
    id: "memory",
    label: "记忆",
    title: "换个会话，也接得上。",
    description:
      "每位 Bot 记住你的偏好和项目背景。你可以查看、修改这些记忆，让下次合作从熟悉开始。",
    conversation: 1,
    detail: "root",
  },
  {
    id: "team",
    label: "团队协作",
    title: "一件工作，让搭档一起完成。",
    description:
      "把不同专长的 Bot 放进一个团队。一起讨论、分工、交付，进展都留在同一个会话里。",
    conversation: 1,
    detail: "root",
  },
  {
    id: "routines",
    label: "定时工作",
    title: "定好时间，让它按时开工。",
    description:
      "项目周报、资料整理、每日提醒，交给 Bot 按时处理。回到会话，就能看到结果。",
    conversation: 3,
    detail: "routines",
  },
] as const;

export type TourScene = (typeof tourScenes)[number];
