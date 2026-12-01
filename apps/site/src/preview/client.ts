import type {
  ViewerAction,
  ViewFrame,
} from "@domos/agent/computer/viewer-types";
import type { EngineAnswer } from "@domos/agent/harness/types";
import type { ChatMessage } from "@domos/agent/messages";
import type { ChatView } from "@domos/agent/view";
import { createORPCClient, ORPCError } from "@orpc/client";
import type { client as productClient } from "../../../web/src/client.ts";
import type { WorkData } from "../../../web/src/features/bots/details/use-bot-work.ts";
import { copy, currentLanguage } from "../language.ts";
import {
  bots,
  computer,
  message,
  stories,
  storyFor,
  teamReplies,
  teamView,
  views,
} from "./data.ts";
import { modelCatalog } from "./models.ts";
import { projectFiles } from "./project-files.ts";
import { delay, setPlaybackVisible, tour } from "./tour.ts";

type Client = typeof productClient;
export let computerScope = `website-demo:${computer.id}:${tour?.id ?? (matchMedia("(max-width: 719px)").matches ? "mobile" : "desktop")}`;
export function selectComputer(id: string) {
  computerScope = id;
  window.dispatchEvent(new Event("domos:computer"));
}
const changes = new EventTarget();
const frames = new Map<string, ViewFrame>();
const controls = new Set<string>();
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    location.origin,
  );
  if (url.pathname === "/files/31/launch.png/preview")
    return Promise.resolve(
      Response.json({
        width: 960,
        height: 540,
        thumbnail: "/files/31/launch.png",
      }),
    );
  return nativeFetch(input, init);
};
const frameCache = new Map<string, Promise<ViewFrame>>();
async function loadFrame(
  service: "browser" | "desktop",
  done = false,
): Promise<ViewFrame> {
  const key = `${service}:${done}`;
  let cached = frameCache.get(key);
  if (!cached) {
    cached = readFrame(service, done);
    frameCache.set(key, cached);
    cached.catch(() => frameCache.delete(key));
  }
  return cached;
}
async function readFrame(
  service: "browser" | "desktop",
  done: boolean,
): Promise<ViewFrame> {
  const response = await fetch(
    `/${service}-sample${done ? "-done" : ""}${currentLanguage() === "en" ? "-en" : ""}.png`,
  );
  const blob = await response.blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return {
    seq: done ? 2 : 1,
    data,
    width: 960,
    height: 600,
    mimeType: "image/png",
    timestamp: Date.now(),
  };
}
async function* screen(
  id: number,
  service: "browser" | "desktop",
  signal?: AbortSignal,
) {
  const key = `${id}:${service}`;
  const first = await loadFrame(service);
  frames.set(key, first);
  try {
    yield { type: "ready", id: key };
    yield* watch(
      () => ({ type: "frame", frame: frames.get(key) ?? first }),
      signal,
    );
  } finally {
    frames.delete(key);
    controls.delete(key);
  }
}
function answer(id: number, requestId: string, value: EngineAnswer) {
  const current = view(id);
  const card = current.messages.find(
    (item) =>
      item.approval?.request.id === requestId ||
      item.takeover?.id === requestId,
  );
  if (
    !card ||
    (card.approval && card.approval.state !== "pending") ||
    (card.takeover && !["waiting", "controlling"].includes(card.takeover.state))
  )
    return;
  if (card.approval) {
    card.approval.state = value.allow ? "answered" : "denied";
    card.approval.answer = value;
  }
  if (card.takeover) {
    card.takeover.state = value.allow ? "done" : "cancelled";
    controls.delete(`${id}:${card.takeover.service}`);
  }
  card.pending = false;
  current.approvals = current.approvals?.filter(
    (request) => request.id !== requestId,
  );
  const result =
    requestId === "focus"
      ? currentLanguage() === "en"
        ? `I'll continue with ${card.approval?.request.options?.find((option) => option.id === value.optionId)?.label ?? "the selected focus"}.`
        : `按${card.approval?.request.options?.find((option) => option.id === value.optionId)?.label ?? "所选方向"}继续整理。`
      : requestId === "tests"
        ? copy("测试已完成：6 项通过。")
        : requestId === "browser"
          ? copy("验证完成，已继续读取页面。")
          : requestId === "desktop"
            ? copy("项目简报已确认，可以继续整理。")
            : copy("示例服务已连接。");
  current.messages.push(
    message(
      crypto.randomUUID(),
      "assistant",
      value.allow ? result : copy("已取消这一步。你可以继续安排其他工作。"),
      card.turnId ?? card.id,
    ),
  );
  publish();
}
const active = new Map<number, AbortController>();
function publish() {
  changes.dispatchEvent(new Event("change"));
}

export function observePreview<T>(read: () => T) {
  let value = copyPreviewValue(undefined, read()) as T;
  const update = () => {
    const next = copyPreviewValue(value, read()) as T;
    if (next === value) return false;
    value = next;
    return true;
  };
  return {
    snapshot: () => value,
    subscribe(listener: () => void) {
      const change = () => {
        if (update()) listener();
      };
      changes.addEventListener("change", change);
      change();
      return () => changes.removeEventListener("change", change);
    },
  };
}

function copyPreviewValue(previous: unknown, value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const keys = Object.keys(value);
  const old = previous && typeof previous === "object" ? previous : undefined;
  let next: object | undefined =
    old &&
    Array.isArray(old) === Array.isArray(value) &&
    Object.keys(old).length === keys.length &&
    keys.every((key) => Object.hasOwn(old, key))
      ? undefined
      : Array.isArray(value)
        ? []
        : {};
  for (const key of keys) {
    const before = old && Reflect.get(old, key);
    const child = copyPreviewValue(before, Reflect.get(value, key));
    if (!next && !Object.is(before, child))
      next = Array.isArray(old) ? [...old] : { ...old };
    if (next) Reflect.set(next, key, child);
  }
  return next ?? old;
}

async function* watch<T>(read: () => T, signal?: AbortSignal) {
  const store = observePreview(read);
  let wake: (() => void) | undefined;
  const notify = () => wake?.();
  const unsubscribe = store.subscribe(notify);
  signal?.addEventListener("abort", notify);
  try {
    while (!signal?.aborted) {
      const pending = new Promise<void>((resolve) => {
        wake = resolve;
      });
      yield store.snapshot();
      await pending;
    }
  } finally {
    unsubscribe();
    signal?.removeEventListener("abort", notify);
  }
}
export function view(id: number) {
  const value = views.get(id);
  if (!value)
    throw new ORPCError("NOT_FOUND", { message: copy("请选择一个演示会话。") });
  return value;
}
function catalog() {
  return modelCatalog;
}
function profile(id: number) {
  const story =
    stories.find((story) => story.provider === view(id).engine?.provider) ??
    storyFor(id);
  return {
    config: view(id).engine,
    approvalModes: ["ask", "full"],
    automaticApproval: false,
    computerId: computer.id,
    catalog: catalog(),
    connection: connection(id),
    model: {
      id: view(id).engine?.model ?? story.model,
      name: view(id).engine?.model ?? story.model,
    },
    revision: 1,
    runtime: null,
    busy: view(id).busy,
    error: null,
    prepared: true,
    providers: modelCatalog.map((item) => ({
      id: item.id,
      name: item.name,
    })),
  };
}
function connection(id: number, config = view(id).engine) {
  return {
    installed: true,
    authenticated: true,
    status: "ready",
    models:
      modelCatalog.find((item) => item.id === config?.provider)?.models ?? [],
    controls: { options: [] },
  };
}
export function directory() {
  return {
    items: bots,
    computers: [computerStatus],
    defaultComputerId: computer.id,
    bindings: Object.fromEntries(
      bots.map((bot) => [
        bot.id,
        {
          computerId: computer.id,
          directory: computerStatus.directory,
          revision: 1,
          requestId: `demo:${computer.id}:${bot.id}`,
        },
      ]),
    ),
  };
}
const computerStatus = {
  id: computer.id,
  name: computer.name,
  kind: "process" as const,
  deployment: "native" as const,
  state: "running" as const,
  os: "windows",
  arch: "x64",
  directory: "C:\\Projects\\domos-demo",
  boundary: "host" as const,
  network: "host" as const,
  error: null,
  authorized: true,
  capabilities: { commands: true, files: true, desktop: false as const },
  busy: false,
  local: computer.id === "local",
};
function createWork(): WorkData {
  return {
    memory: tour
      ? [
          {
            id: "report",
            botId: 1,
            text: copy("周报先写结论，保持简短。"),
            category: "profile",
            revision: 1,
            updatedAt: Date.now(),
            source: "user",
            requestId: "report",
            origin: "manual",
            userAuthored: true,
          },
          {
            id: "project",
            botId: 1,
            text: copy(
              "正在准备周五的产品发布。重点是搜索页、发布简报和演示素材。",
            ),
            category: "work",
            revision: 1,
            updatedAt: Date.now(),
            source: "user",
            requestId: "project",
            origin: "manual",
            userAuthored: true,
          },
        ]
      : [],
    memoryUsage: { profile: 57, work: 96 },
    memoryReviewEnabled: true,
    skills: [],
    nativeSkills: [],
    nativeSkillsProvider: undefined,
    nativeSkillsNotice: undefined,
    routines: {
      items: tour
        ? [
            {
              id: "weekly",
              botId: 3,
              title: copy("整理本周项目进度"),
              instructions: copy("整理项目进展，写一份简短周报。"),
              schedule: {
                type: "cron",
                expression: "0 9 * * 1",
                timeZone: "Asia/Shanghai",
              },
              skillIds: [],
              enabled: true,
              nextAt: Date.now() + 86400000,
              taskId: null,
              revision: 1,
              requestId: "weekly",
              source: "user",
            },
            {
              id: "daily",
              botId: 3,
              title: copy("准备每日工作清单"),
              instructions: copy("整理今天的待办事项。"),
              schedule: {
                type: "cron",
                expression: "0 8 * * 1-5",
                timeZone: "Asia/Shanghai",
              },
              skillIds: [],
              enabled: true,
              nextAt: Date.now() + 3600000,
              taskId: null,
              revision: 1,
              requestId: "daily",
              source: "user",
            },
          ]
        : [],
      runs: [],
    },
  };
}
let work = createWork();

export function resetClient() {
  stopPlayback();
  active.clear();
  frames.clear();
  controls.clear();
  Object.assign(computerStatus, {
    id: computer.id,
    name: computer.name,
    local: computer.id === "local",
  });
  work = createWork();
  selectComputer(
    `website-demo:${computer.id}:${tour?.id ?? (matchMedia("(max-width: 719px)").matches ? "mobile" : "desktop")}`,
  );
}

function stop(id: number) {
  active.get(id)?.abort();
  active.delete(id);
  const current = view(id);
  const run = current.runs?.at(-1);
  if (run?.status === "running") {
    run.status = "stopped";
    run.endedAt = Date.now();
  }
  current.busy = false;
  current.processing = false;
  current.activeTurnId = null;
  if (current.draft) {
    current.messages.push({ ...current.draft, pending: false, stopped: true });
    current.draft = null;
  }
  for (const bot of bots) bot.busy = false;
  publish();
}
async function play(
  id: number,
  text: string,
  requestId: string,
  signal?: AbortSignal,
) {
  return playTurn(id, text, requestId, view(id), storyFor(id).answer, signal);
}
async function playTurn(
  id: number,
  text: string,
  requestId: string,
  current: ChatView,
  response: string,
  parentSignal?: AbortSignal,
) {
  stop(id);
  const controller = new AbortController();
  active.set(id, controller);
  const signal = parentSignal
    ? AbortSignal.any([parentSignal, controller.signal])
    : controller.signal;
  const story = storyFor(id);
  const turn = `demo-${crypto.randomUUID()}`;
  const author = bots.find((bot) => bot.id === story.botId);
  const entry = (value: ChatMessage): ChatMessage =>
    current === teamView && author
      ? {
          ...value,
          author: {
            botId: author.id,
            name: author.name,
            avatar: author.avatar,
          },
          sessionId: author.id,
        }
      : value;
  const user = message(`${Date.now()}1`, "user", text, turn);
  user.requestId = requestId;
  if (current !== teamView) current.messages.push(user);
  current.busy = true;
  current.processing = true;
  current.activeTurnId = turn;
  const run: NonNullable<ChatView["runs"]>[number] = {
    turnId: turn,
    ...(current === teamView && author
      ? {
          author: {
            botId: author.id,
            name: author.name,
            avatar: author.avatar,
          },
          sessionId: author.id,
        }
      : {}),
    provider: story.provider,
    model: story.model,
    status: "running" as const,
    startedAt: Date.now(),
  };
  current.runs ??= [];
  current.runs.push(run);
  if (current === teamView && author)
    current.activity = [
      {
        botId: author.id,
        sessionId: author.id,
        executionId: turn,
        processing: true,
        author: run.author,
      },
    ];
  const bot = bots.find((bot) => bot.id === story.botId);
  if (bot) bot.busy = true;
  publish();
  try {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const [index, name] of (current === teamView
      ? story.tools.slice(0, 1)
      : story.tools
    ).entries()) {
      await delay(reduced ? 10 : 800, signal);
      const callId = `${turn}-tool-${index}`;
      const step: ChatMessage = {
        ...message(`${Date.now()}${index}`, "assistant", "", turn),
        content: [
          {
            type: "toolCall",
            key: callId,
            id: callId,
            name,
            arguments: { path: story.file },
          },
        ],
      };
      current.messages.push(entry(step));
      publish();
      await delay(reduced ? 10 : 600, signal);
      current.messages.push(
        entry({
          ...message(
            `${Date.now()}${index}`,
            "toolResult",
            name === "exec_command"
              ? "6 tests passed"
              : copy("演示步骤已完成。"),
            turn,
          ),
          toolCallId: callId,
          toolName: name,
          toolStatus: "done",
        }),
      );
      publish();
    }
    const answer = entry(message(`${Date.now()}9`, "assistant", "", turn));
    answer.pending = true;
    current.draft = answer;
    const chunks = Array.from(
      response ||
        copy(
          "收到。我会从这份工作继续。你可以切换会话，查看其他工具和交互示例。",
        ),
    );
    for (let end = 0; end < chunks.length; end += 8) {
      signal.throwIfAborted();
      answer.content = [
        {
          type: "text",
          text: chunks.slice(0, reduced ? chunks.length : end + 8).join(""),
          key: `${answer.id}:text`,
        },
      ];
      current.draft = { ...answer };
      publish();
      if (reduced) break;
      await delay(40, signal);
    }
    current.messages.push({ ...answer, pending: false });
    current.draft = null;
    run.status = "ended";
    run.endedAt = Date.now();
    current.activeTurnId = null;
    current.busy = false;
    current.processing = false;
    if (current === teamView) current.activity = [];
    if (bot) bot.busy = false;
    if (active.get(id) === controller) active.delete(id);
    publish();
  } catch (error) {
    if (!signal.aborted) throw error;
    run.status = "stopped";
    run.endedAt = Date.now();
    if (current.draft)
      current.messages.push({
        ...current.draft,
        pending: false,
        stopped: true,
      });
    current.draft = null;
    current.busy = false;
    current.processing = false;
    if (current === teamView) current.activity = [];
    current.activeTurnId = null;
    if (bot) bot.busy = false;
    if (active.get(id) === controller) active.delete(id);
    publish();
  }
}

export const client = createORPCClient<Client>({
  async call(path, input, options) {
    const route = path.join(".");
    const args = (input ?? {}) as {
      botId?: number;
      id?: number | string;
      text?: string;
      requestId?: string;
      title?: string;
      path?: string;
      query?: string;
      config?: ChatView["engine"];
      service?: "browser" | "desktop";
      view?: string;
      action?: ViewerAction;
      allow?: boolean;
      optionId?: string;
      answers?: EngineAnswer["answers"];
      enabled?: boolean;
      category?: "profile" | "work";
    };
    const id = args.botId ?? bots[0]?.id;
    if (id === undefined) throw new ORPCError("NOT_FOUND");
    switch (route) {
      case "send":
        void play(id, args.text ?? "", args.requestId ?? crypto.randomUUID());
        return {};
      case "stop":
        stop(id);
        return {};
      case "engines.answer":
        answer(id, String(args.id), {
          allow: args.allow ?? false,
          optionId: args.optionId,
          answers: args.answers,
          text: args.text,
        });
        return {};
      case "engines.credentials":
        answer(id, String(args.id), { allow: true });
        return {};
      case "engines.takeRequest": {
        const card = view(id).messages.find(
          (item) => item.takeover?.id === args.id,
        );
        if (card?.takeover) card.takeover.state = "controlling";
        if (args.view) controls.add(args.view);
        publish();
        return {};
      }
      case "computer.watch":
        return screen(id, args.service ?? "browser", options.signal);
      case "computer.input": {
        const key = args.view ?? `${id}:browser`;
        const service = key.endsWith(":desktop") ? "desktop" : "browser";
        if (args.action?.type === "take") controls.add(key);
        if (args.action?.type === "back") controls.delete(key);
        if (
          controls.has(key) &&
          args.action?.type === "pointer" &&
          args.action.event === "up"
        ) {
          frames.set(key, await loadFrame(service, true));
          publish();
        }
        return { controlling: controls.has(key) };
      }
      case "files.linkPreview":
        return { title: "GitHub Projects" };
      case "bots.list":
        return bots;
      case "teams.send":
        void playTeam(args.text ?? "", args.requestId ?? crypto.randomUUID());
        return {};
      case "teams.stop":
        for (const controller of active.values()) controller.abort();
        return {};
      case "chats.attention":
        return watch(() => ({ counts: {}, events: [] }), options.signal);
      case "chats.receipts":
        return {};
      case "chats.search":
        return { items: [], hasMore: false };
      case "computer.node":
        return { id: computer.id, name: computer.name, state: "running" };
      case "computer.list":
        return {
          items: [computerStatus],
          defaultId: computer.id,
          bindings: directory().bindings,
        };
      case "computer.setup":
        return { available: true, local: true, defaultId: computer.id };
      case "computer.services":
        return {
          browser: { enabled: true, available: true, mode: "headless" },
          desktop: { enabled: true, available: true },
        };
      case "work.get":
        return work;
      case "work.subscribe":
        return watch(() => work, options.signal);
      case "work.routines.test": {
        const item = work.routines.items.find((item) => item.id === args.id);
        if (!item) throw new ORPCError("NOT_FOUND");
        const run: WorkData["routines"]["runs"][number] = {
          id: crypto.randomUUID(),
          routineId: item.id,
          botId: id,
          title: item.title,
          mode: "test",
          scheduledAt: Date.now(),
          firedAt: Date.now(),
          finishedAt: null,
          coalesced: false,
          status: "running",
          error: null,
          content: "",
          requestId: args.requestId ?? "demo",
          submissionId: null,
        };
        work.routines.runs.push(run);
        const current = view(id);
        void play(id, item.instructions, run.requestId).then(() => {
          run.turnId = current.runs?.at(-1)?.turnId;
          run.status =
            current.runs?.at(-1)?.status === "ended" ? "done" : "stopped";
          run.finishedAt = Date.now();
          run.content = storyFor(id).answer;
          publish();
        });
        publish();
        return run;
      }
      case "work.routines.enable": {
        const item = work.routines.items.find((item) => item.id === args.id);
        if (item) {
          item.enabled = Boolean(args.enabled);
          item.revision++;
        }
        publish();
        return item;
      }
      case "work.memory.save": {
        const item = work.memory.find((item) => item.id === args.id);
        if (item) {
          item.text = args.text ?? item.text;
          item.revision++;
        } else
          work.memory.push({
            id: crypto.randomUUID(),
            botId: id,
            text: args.text ?? "",
            category: args.category ?? "work",
            revision: 1,
            updatedAt: Date.now(),
            source: "user",
            requestId: args.requestId ?? crypto.randomUUID(),
            origin: "manual",
            userAuthored: true,
          });
        publish();
        return item;
      }
      case "work.memory.delete":
        work.memory = work.memory.filter((item) => item.id !== args.id);
        publish();
        return {};
      case "work.profile":
        return {
          ...bots.find((bot) => bot.id === storyFor(id).botId),
          instructions: copy("你是一位细心的工作搭档。"),
          model: null,
        };
      case "engines.get":
        return profile(id);
      case "engines.models":
        return catalog();
      case "engines.inspect":
      case "engines.available":
      case "engines.status":
        return connection(id, args.config);
      case "engines.loginState":
        return { state: "idle" };
      case "engines.configure":
      case "engines.select":
        if (args.config) view(id).engine = args.config;
        publish();
        return profile(id);
      case "engines.controls":
        return { options: [] };
      case "models.visibility":
        return [];
      case "bots.characters":
        return [];
      case "files.list":
        return { items: [], hasMore: false };
      case "files.subscribe":
        return watch(() => [], options.signal);
      case "conversations.list":
        return bots.find((bot) => bot.id === id)?.conversations ?? [];
      case "conversations.create": {
        const owner = bots.find((bot) => bot.id === id);
        if (!owner) throw new ORPCError("NOT_FOUND");
        const created = Math.max(...views.keys()) + 1;
        const conversation = {
          id: created,
          provider: storyFor(id).provider,
          title: copy("新会话"),
          archived: false,
          status: "idle" as const,
          createdAt: Date.now(),
        };
        owner.conversations?.push(conversation);
        views.set(created, {
          ...view(id),
          id: created,
          messages: [],
          runs: [],
        });
        publish();
        return conversation;
      }
      case "files.projectList": {
        const paths = args.query
          ? Object.keys(projectFiles)
          : args.path === "src"
            ? Object.keys(projectFiles).filter((path) =>
                path.startsWith("src/"),
              )
            : ["src", "README.md"];
        return {
          scope: computerScope,
          directory: computerStatus.directory,
          computerId: computer.id,
          path: args.path ?? "",
          entries: paths
            .filter((path) => !args.query || path.includes(args.query))
            .map((path) => ({
              name: path.split("/").at(-1),
              path,
              kind: path === "src" ? "directory" : "file",
            })),
          next: null,
          truncated: false,
        };
      }
      case "files.projectRead": {
        const text = projectFiles[args.path ?? ""];
        if (text === undefined) throw new ORPCError("NOT_FOUND");
        return {
          scope: computerScope,
          directory: computerStatus.directory,
          computerId: computer.id,
          path: args.path,
          text,
          size: new TextEncoder().encode(text).length,
          version: "demo-1",
          truncated: false,
        };
      }
      case "files.projectChanges":
        return watch(
          () => ({ paths: [], scope: computerScope }),
          options.signal,
        );
      default:
        console.info("Demo action:", route);
        throw new ORPCError("BAD_REQUEST", {
          message: copy("请下载桌面版，使用这项功能。"),
        });
    }
  },
});
window.addEventListener("pagehide", () => {
  for (const controller of active.values()) controller.abort();
});
window.addEventListener("message", (event) => {
  if (
    event.origin === location.origin &&
    event.source === parent &&
    event.data?.type === "domos-demo" &&
    event.data.action === "visibility"
  )
    setPlaybackVisible(Boolean(event.data.visible));
});

export function stopPlayback() {
  for (const controller of active.values()) controller.abort();
}

export async function waitForTurn(id: number | "launch", signal: AbortSignal) {
  for await (const current of watch(
    () => (id === "launch" ? teamView : view(id)),
    signal,
  )) {
    if (
      !current?.busy &&
      (id !== "launch" || current?.runs?.length === teamReplies.length)
    )
      return;
  }
}

export function addTakeover(service: "browser" | "desktop") {
  const current = view(2);
  const source = view(service === "browser" ? 12 : 22);
  const card = source.messages.find((item) => item.takeover);
  if (!card) return;
  const turn = current.runs?.at(-1)?.turnId ?? "demo-takeover";
  const added = {
    ...structuredClone(card),
    ...message(`tour-${service}`, "assistant", "", turn),
  };
  current.messages.push(added);
  current.approvals = source.approvals?.map((request) => ({
    ...structuredClone(request),
    takeover: added.takeover,
  }));
  publish();
}

async function playTeam(text: string, requestId: string) {
  const current = teamView;
  if (!current) return;
  const user = message(crypto.randomUUID(), "user", text, "team-task");
  user.requestId = requestId;
  current.messages = [user];
  current.runs = [];
  for (const [id, reply] of teamReplies) {
    document.documentElement.dataset.demoStep = `team-${id}`;
    await playTurn(id, "", `team-${id}`, current, reply);
    if (current.runs?.at(-1)?.status !== "ended") break;
  }
}
