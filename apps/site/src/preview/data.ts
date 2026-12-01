import type { Bot, BotPresence } from "@domos/agent/bots";
import type { EngineApproval } from "@domos/agent/harness/types";
import type { ChatMessage } from "@domos/agent/messages";
import { approvalMessage } from "@domos/agent/messages";
import type { Team } from "@domos/agent/teams";
import type { ChatView } from "@domos/agent/view";
import { characterSeed } from "@domos/ui/characters";
import { copy } from "../language.ts";
import { tour } from "./tour.ts";

export const computers = [
  { id: "local", name: copy("我的电脑"), mode: "local" as const },
  { id: "studio", name: copy("工作室电脑"), mode: "existing" as const },
  { id: "server", name: copy("开发服务器"), mode: "existing" as const },
] as const;
const readComputer = () =>
  computers.find(
    (item) => item.id === new URLSearchParams(location.search).get("computer"),
  ) ?? computers[0];
export let computer = readComputer();
const now = Date.now();
const seeds = [
  characterSeed("chat", "#f69dd1"),
  characterSeed("soft", "#a79aff"),
  characterSeed("bunny", "#b4d97a"),
] as const;
export const stories = [
  {
    id: 1,
    computer: "local",
    name: "Momo",
    provider: "claude",
    model: "claude-sonnet-4-6",
    title: copy("选一个项目管理工具"),
    prompt: copy(
      "我们是三个人的开发团队。帮我比较几种项目管理工具，整理成表。",
    ),
    answer: copy(
      "先从现有工作习惯选，不必急着迁移。\n\n| 你们最常做的事 | 可以先试 |\n| --- | --- |\n| 管理代码和问题 | GitHub Projects |\n| 跟进开发任务 | Linear |\n| 整理文档和会议 | Notion |\n\n**我的建议：**先用现有代码仓库里的项目看板跑一周，再决定是否增加工具。对比已整理到 `工具对比.md`。",
    ),
    tools: ["web_search", "read_page", "write_file"],
    file: copy("工具对比.md"),
  },
  {
    id: 2,
    computer: "local",
    name: "Pip",
    provider: "codex",
    model: "gpt-5.3-codex",
    title: copy("给项目加一个搜索页"),
    prompt: copy(
      "给这个项目加一个搜索页，支持按标题筛选。做好后检查浏览器效果，再跑测试。",
    ),
    answer: copy(
      "搜索页做好了。输入标题，就能筛选结果。\n\n| 已完成 | 结果 |\n| --- | --- |\n| 搜索交互 | 即时筛选，忽略大小写 |\n| 浏览器检查 | 桌面和窄屏均可使用 |\n| 自动测试 | 6 项通过 |\n\n代码保存在 `src/search.ts`，你可以打开项目文件查看实现。",
    ),
    tools: ["read_file", "apply_patch", "browser", "exec_command"],
    file: "src/search.ts",
  },
  {
    id: 3,
    computer: "local",
    name: "Olive",
    provider: "pi",
    model: "claude-sonnet-4-6",
    title: copy("本周要做的事"),
    prompt: copy("整理今天的会议记录，告诉我下一步做什么。"),
    answer: copy(
      "有三件事需要跟进。\n\n1. **确认需求。** 今天把两处待定项发给团队。\n2. **准备预览。** 周四前完成搜索页面。\n3. **收集反馈。** 周五邀请首批用户试用。\n\n我已经把会议决定和待办分开整理。下次可以从这里继续。",
    ),
    tools: ["read_file", "memory_save", "write_file"],
    file: copy("会议纪要.md"),
  },
  {
    id: 4,
    computer: "studio",
    name: "Nova",
    provider: "cursor",
    model: "auto",
    title: copy("产品页的最后一遍检查"),
    prompt: copy("帮我检查产品页的键盘导航与小屏布局。"),
    answer: copy(
      "键盘可以到达导航、演示窗口和下载入口。\n\n- 小屏下导航折叠，正文保持单列。\n- 按钮有明确的焦点反馈。\n- 减少动态效果时，内容直接显示。\n\n还需要你在真实手机上确认一次触控体验。",
    ),
    tools: ["read_file", "browser", "exec_command"],
    file: copy("检查记录.md"),
  },
  {
    id: 5,
    computer: "server",
    name: "Atlas",
    provider: "opencode",
    model: "claude-sonnet-4-6",
    title: copy("检查服务状态"),
    prompt: copy("检查开发环境的服务状态，整理给我。"),
    answer: copy(
      "开发环境已就绪。\n\n| 服务 | 状态 |\n| --- | --- |\n| API | 运行中 |\n| 数据库 | 连接正常 |\n| 测试 | 12 项通过 |\n\n检查记录已经保存在项目目录。",
    ),
    tools: ["exec_command", "read_file", "write_file"],
    file: copy("服务检查.md"),
  },
] as const;
type Scene =
  | "question"
  | "browser"
  | "permission"
  | "desktop"
  | "media"
  | "credential";
export type Story = Omit<
  (typeof stories)[number],
  "id" | "title" | "prompt" | "answer" | "tools"
> & {
  id: number;
  botId: number;
  title: string;
  prompt: string;
  answer: string;
  tools: readonly string[];
  scene?: Scene;
};
function conversation(
  id: number,
  botId: number,
  title: string,
  prompt: string,
  scene: Scene,
): Story {
  const owner = stories.find((story) => story.id === botId) ?? stories[0];
  return { ...owner, id, botId, title, prompt, scene, tools: [], answer: "" };
}

let sequence = 0;
export function message(
  id: string,
  role: ChatMessage["role"],
  text: string,
  turnId: string,
): ChatMessage {
  return {
    id,
    role,
    turnId,
    cursor: `${++sequence}:0`,
    stopped: false,
    timestamp: now + sequence,
    content: [{ type: "text", text, key: `${id}:text` }],
  };
}

export const teamReplies = [
  [
    1,
    copy(
      "我来整理发布重点。Pip 检查代码，Olive 整理资料，Nova 设计页面，Atlas 检查服务。",
    ),
  ],
  [2, copy("搜索功能已完成。6 项测试通过，代码在 src/search.ts。")],
  [3, copy("发布简报已准备好。产品变化和下一步都已整理。")],
  [6, copy("页面与配图已检查。桌面和手机布局都能使用。")],
  [7, copy("API 与数据库运行正常。发布检查已完成，可以开始验收。")],
] as const;

function createData() {
  const teamStories =
    tour?.id === "team"
      ? [
          { ...stories[3], id: 6, computer: "local" as const },
          { ...stories[4], id: 7, computer: "local" as const },
        ]
      : [];
  const allStories = [...stories, ...teamStories];
  const conversations: Story[] = [
    ...allStories.map((story) => ({ ...story, botId: story.id })),
    conversation(
      11,
      1,
      copy("一起选调研方向"),
      copy("查一下这几款项目管理工具，再帮我选一个。"),
      "question",
    ),
    conversation(
      12,
      1,
      copy("接着浏览网页"),
      copy("帮我查看这个项目的公开资料。"),
      "browser",
    ),
    conversation(
      21,
      2,
      copy("检查代码与测试"),
      copy("改好搜索功能后，请跑一遍项目测试。"),
      "permission",
    ),
    conversation(
      22,
      2,
      copy("整理项目文件"),
      copy("把项目简报放到发布目录，我来确认一下。"),
      "desktop",
    ),
    conversation(
      31,
      3,
      copy("发布素材都在这里"),
      copy("帮我准备发布配图、提示音、视频和一份简报。"),
      "media",
    ),
    conversation(
      32,
      3,
      copy("连接我的服务"),
      copy("连接一个服务，用来读取项目数据。"),
      "credential",
    ),
  ];
  const bots: BotPresence[] = allStories
    .filter((story) => story.computer === computer.id)
    .map((story, index) => ({
      id: story.id as Bot["id"],
      name: story.name,
      avatar: seeds[index % seeds.length] ?? seeds[0],
      revision: 1,
      busy: false,
      preview: story.answer.split("\n")[0] ?? story.answer,
      lastMessageAt: now - index * 60_000,
      conversations: conversations
        .filter((item) => item.botId === story.id)
        .map((item) => ({
          id: item.id,
          provider: story.provider,
          title: item.title,
          archived: false,
          status: "idle",
          updatedAt: now,
          createdAt: now - 3600_000,
        })),
    }));
  const views = new Map<number, ChatView>();
  for (const story of conversations.filter(
    (item) => item.computer === computer.id,
  )) {
    const bot = { id: story.id };
    const initial: ChatView = {
      id: bot.id,
      model: null,
      instructions: "",
      busy: false,
      failed: false,
      activeTurnId: null,
      draft: null,
      tools: [],
      engine: {
        provider: story.provider,
        model: story.model,
        approvalMode: "ask",
      },
      messages: [
        message(`${bot.id}01`, "user", story.prompt, `${bot.id}01`),
        ...story.tools.flatMap((name, index): ChatMessage[] => {
          const callId = `${bot.id}-sample-${index}`;
          return [
            {
              ...message(`${bot.id}1${index}`, "assistant", "", `${bot.id}01`),
              content: [
                {
                  type: "toolCall",
                  key: callId,
                  id: callId,
                  name,
                  arguments: { path: story.file },
                },
              ],
            },
            {
              ...message(
                `${bot.id}2${index}`,
                "toolResult",
                name === "exec_command"
                  ? "6 tests passed"
                  : copy("演示步骤已完成。"),
                `${bot.id}01`,
              ),
              toolCallId: callId,
              toolName: name,
              toolStatus: "done",
            },
          ];
        }),
        ...(story.scene
          ? sceneMessages(story)
          : [message(`${bot.id}02`, "assistant", story.answer, `${bot.id}01`)]),
      ],
      runs: [
        {
          turnId: `${bot.id}01`,
          provider: story.provider,
          model: story.model,
          startedAt: now - 20_000,
          endedAt: now - 5_000,
          status: "ended",
        },
      ],
    };
    initial.approvals = initial.messages.flatMap((item): EngineApproval[] =>
      item.approval
        ? [item.approval.request]
        : item.takeover
          ? [
              {
                id: item.takeover.id,
                kind: "permission",
                title: "",
                detail: "",
                takeover: item.takeover,
              },
            ]
          : [],
    );
    views.set(bot.id, initial);
  }

  if (
    tour?.id === "execution" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const execution = views.get(2);
    if (execution) {
      execution.messages = [];
      execution.runs = [];
    }
  }
  if (
    tour?.id === "execution" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const execution = views.get(2);
    const source = views.get(12);
    const card = source?.messages.find((item) => item.takeover);
    if (execution && source && card) {
      execution.messages.push(card);
      execution.approvals = source.approvals;
    }
  }

  const teams: Team[] =
    tour?.id === "team"
      ? [
          {
            id: "launch",
            name: copy("产品发布"),
            purpose: copy("一起完成发布简报、页面和素材。"),
            members: [1, 2, 3, 6, 7],
            owner: 1,
          },
        ]
      : [];
  const teamSource = views.get(1);
  const teamView: ChatView | undefined = teamSource && {
    ...teamSource,
    messages: [
      message(
        "team-user",
        "user",
        copy("准备周五的产品发布。请一起完成页面、简报和素材。"),
        "team-turn",
      ),
      ...teamReplies.flatMap(([id, text], index) => {
        const author = bots.find((bot) => bot.id === id);
        if (!author) return [];
        return [
          {
            ...message(
              `team-${index}`,
              "assistant",
              String(text),
              `team-turn-${index}`,
            ),
            author: {
              botId: author.id,
              name: author.name,
              avatar: author.avatar,
            },
            sessionId: author.id,
          },
        ];
      }),
    ],
    runs: [],
  };

  if (
    tour?.id === "team" &&
    teamView &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    teamView.messages = [];

  return { bots, conversations, views, teams, teamView };
}

export let { bots, conversations, views, teams, teamView } = createData();

export function resetData() {
  computer = readComputer();
  sequence = 0;
  ({ bots, conversations, views, teams, teamView } = createData());
}

export const storyFor = (id: number) =>
  conversations.find((story) => story.id === id) ??
  conversations.find(
    (story) =>
      story.id ===
      (bots.find(
        (bot) =>
          bot.id === id ||
          bot.conversations?.some((conversation) => conversation.id === id),
      )?.id ?? id),
  ) ?? { ...stories[0], botId: stories[0].id };

function sceneMessages(story: Story): ChatMessage[] {
  const turn = `${story.id}01`;
  const text = (value: string) =>
    message(`${story.id}-${++sequence}`, "assistant", value, turn);
  const ask = (request: EngineApproval) => ({
    ...approvalMessage(
      { ...request, requestedAt: now + sequence + 1 },
      "pending",
    ),
    turnId: turn,
    cursor: `${++sequence}:0`,
  });
  switch (story.scene) {
    case "question":
      return [
        text(copy("我找到了官方项目看板。先确认你的重点，再做比较。")),
        {
          ...text(""),
          link: {
            title: "GitHub Projects",
            body: copy("把问题、拉取请求和项目进度放在一个看板。"),
            label: copy("查看官方介绍"),
            url: "https://github.com/features/issues",
          },
        },
        ask({
          id: "focus",
          kind: "question",
          title: copy("这次调研优先看什么？"),
          detail: copy("选一个方向，我会据此比较。"),
          options: [
            { id: "speed", label: copy("开发效率") },
            { id: "docs", label: copy("文档协作") },
            { id: "simple", label: copy("简单易用") },
          ],
        }),
      ];
    case "permission":
      return [
        text(copy("搜索功能已改好。运行测试前，请确认这条命令。")),
        ask({
          id: "tests",
          kind: "permission",
          title: copy("运行项目测试"),
          detail: copy("在当前项目目录执行 pnpm test。"),
          fields: [
            { label: copy("命令"), value: "pnpm test" },
            { label: copy("目录"), value: "C:\\Projects\\search" },
          ],
        }),
      ];
    case "credential":
      return [
        text(copy("这里可以直接配置服务连接。请用任意演示值体验。")),
        ask({
          id: "service",
          kind: "permission",
          title: copy("连接示例服务"),
          detail: copy(
            "请勿输入真实密钥。演示值只用于本次交互，不会保存或发送。",
          ),
          credential: {
            connectionId: "sample",
            revision: 1,
            mode: "secret",
            fields: [{ name: "key", label: copy("演示密钥") }],
          },
        }),
      ];
    case "browser":
    case "desktop": {
      const service = story.scene;
      return [
        text(
          service === "browser"
            ? copy("页面需要你确认。接管后点击示例验证，再把控制权交回来。")
            : copy(
                "文件已经准备好。接管电脑，点选项目简报，再把控制权交回来。",
              ),
        ),
        ask({
          id: service,
          kind: "permission",
          title: "",
          detail: copy("这是本地示例画面。可以点击并完成接管。"),
          takeover: {
            id: service,
            service,
            computerId: computer.id,
            revision: 1,
            state: "waiting",
            ...(service === "browser"
              ? { url: "https://example.com/project" }
              : {}),
          },
        }),
      ];
    }
    case "media":
      return [
        {
          ...text(
            copy("配图和简报已准备好。点击图片查看，播放音视频也能直接预览。"),
          ),
          attachments: [
            {
              id: "launch.png",
              name: copy("发布配图.png"),
              mimeType: "image/png",
              size: 102026,
            },
            {
              id: "intro.wav",
              name: copy("提示音.wav"),
              mimeType: "audio/wav",
              size: 96044,
            },
            {
              id: "preview.mp4",
              name: copy("产品预览.mp4"),
              mimeType: "video/mp4",
              size: 47592,
            },
            {
              id: "brief.md",
              name: copy("发布简报.md"),
              mimeType: "text/markdown",
              size: 185,
            },
          ].map((file) => ({
            ...file,
            ownerBotId: story.botId,
            path: file.name,
          })),
        },
      ];
    default:
      return [];
  }
}
