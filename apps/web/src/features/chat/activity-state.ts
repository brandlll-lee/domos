import type { EngineRun } from "@domos/agent/harness/types";
import type { ChatMessage } from "@domos/agent/messages";
import type { ChatView } from "@domos/agent/view";
import { t } from "@domos/ui/use-locale";

export type WorkActivity = {
  id: string;
  label: string;
  working: boolean;
  attention?: boolean;
  botId?: number;
  author?: ChatMessage["author"];
};

const toolLabels: Record<string, string> = {
  get websearch() {
    return t("正在搜索网页");
  },
  get web_search() {
    return t("正在搜索网页");
  },
  get search_web() {
    return t("正在搜索网页");
  },
  get webfetch() {
    return t("正在读取网页");
  },
  get web_fetch() {
    return t("正在读取网页");
  },
  get read_page() {
    return t("正在读取网页");
  },
  get read() {
    return t("正在读取文件");
  },
  get read_file() {
    return t("正在读取文件");
  },
  get readfile() {
    return t("正在读取文件");
  },
  get bash() {
    return t("正在运行命令");
  },
  get shell() {
    return t("正在运行命令");
  },
  get exec_command() {
    return t("正在运行命令");
  },
  get commandexecution() {
    return t("正在运行命令");
  },
  get write() {
    return t("正在写入文件");
  },
  get write_file() {
    return t("正在写入文件");
  },
  get edit() {
    return t("正在修改文件");
  },
  get apply_patch() {
    return t("正在修改文件");
  },
  get filechange() {
    return t("正在修改文件");
  },
  get grep() {
    return t("正在搜索文件内容");
  },
  get glob() {
    return t("正在查找文件");
  },
  get list_files() {
    return t("正在查看文件目录");
  },
  get memory_list() {
    return t("正在查看记忆");
  },
  get memory_search() {
    return t("正在查找相关记忆");
  },
  get memory_save() {
    return t("正在保存记忆");
  },
  get memory_delete() {
    return t("正在删除记忆");
  },
  get conversation_read() {
    return t("正在查阅聊天记录");
  },
  get attach_file() {
    return t("正在交付文件");
  },
  get send_link_card() {
    return t("正在发送链接");
  },
  get image_generate() {
    return t("正在生成图片");
  },
  get character_list() {
    return t("正在查看角色");
  },
  get bot_update() {
    return t("正在更新角色");
  },
  get routine_list() {
    return t("正在查看例行任务");
  },
  get routine_create() {
    return t("正在申请创建例行任务");
  },
  get routine_manage() {
    return t("正在申请修改例行任务");
  },
  get routine_report() {
    return t("正在提交例行任务结果");
  },
  get bot_list() {
    return t("正在查看伙伴");
  },
  get bot_send() {
    return t("正在向伙伴发送任务");
  },
  get bot_status() {
    return t("正在查看协作进度");
  },
  get bot_cancel() {
    return t("正在取消协作任务");
  },
  get skill_read() {
    return t("正在读取技能");
  },
  get skill_save() {
    return t("正在保存技能");
  },
  get ask_question() {
    return t("正在提交问题");
  },
  get review_draft() {
    return t("正在提交草稿");
  },
  get request_credentials() {
    return t("正在请求配置应用连接");
  },
  get approve() {
    return t("正在请求操作确认");
  },
  get computer_request_takeover() {
    return t("正在请求你接管");
  },
  get computer_assist() {
    return t("正在操作电脑");
  },
  get query_result() {
    return t("正在读取工具结果");
  },
  get tool_search() {
    return t("正在查找可用工具");
  },
  get mcp_call() {
    return t("正在调用应用工具");
  },
  get mcptoolcall() {
    return t("正在调用应用工具");
  },
};

const browserLabels: Record<string, string> = {
  get open() {
    return t("正在打开网页");
  },
  get navigate() {
    return t("正在打开网页");
  },
  get goto() {
    return t("正在打开网页");
  },
  get click() {
    return t("正在点击页面");
  },
  get dblclick() {
    return t("正在双击页面");
  },
  get fill() {
    return t("正在填写表单");
  },
  get type() {
    return t("正在输入内容");
  },
  get press() {
    return t("正在按键");
  },
  get check() {
    return t("正在选择选项");
  },
  get uncheck() {
    return t("正在取消选项");
  },
  get select() {
    return t("正在选择选项");
  },
  get hover() {
    return t("正在查看页面元素");
  },
  get drag() {
    return t("正在拖动页面元素");
  },
  get scroll() {
    return t("正在滚动页面");
  },
  get upload() {
    return t("正在上传文件");
  },
  get download() {
    return t("正在下载文件");
  },
  get screenshot() {
    return t("正在查看页面截图");
  },
  get snapshot() {
    return t("正在读取页面结构");
  },
  get observe() {
    return t("正在观察页面");
  },
  get eval() {
    return t("正在运行页面脚本");
  },
  get batch() {
    return t("正在执行浏览器操作");
  },
  get wait() {
    return t("正在等待页面条件");
  },
  get restart() {
    return t("正在准备浏览器");
  },
  get back() {
    return t("正在返回上一页");
  },
  get forward() {
    return t("正在前往下一页");
  },
  get reload() {
    return t("正在刷新页面");
  },
  get tab_new() {
    return t("正在打开标签页");
  },
  get tab_list() {
    return t("正在查看标签页");
  },
  get tab_switch() {
    return t("正在切换标签页");
  },
  get tab_close() {
    return t("正在关闭标签页");
  },
  get close() {
    return t("正在关闭浏览器");
  },
};
const desktopLabels: Record<string, string> = {
  get run_steps() {
    return t("正在执行电脑操作");
  },
  get zoom() {
    return t("正在查看屏幕细节");
  },
  get get_screen_size() {
    return t("正在读取屏幕信息");
  },
  get get_agent_cursor_state() {
    return t("正在读取光标状态");
  },
  get parse_visual_regions() {
    return t("正在读取屏幕区域");
  },
  get list_windows() {
    return t("正在查看电脑窗口");
  },
  get list_apps() {
    return t("正在查看电脑应用");
  },
  get get_window_state() {
    return t("正在读取窗口状态");
  },
  get get_desktop_state() {
    return t("正在查看桌面");
  },
  get screenshot() {
    return t("正在查看屏幕");
  },
  get capture_screen() {
    return t("正在查看屏幕");
  },
  get click() {
    return t("正在点击电脑界面");
  },
  get double_click() {
    return t("正在双击电脑界面");
  },
  get set_value() {
    return t("正在填写电脑界面");
  },
  get type_text() {
    return t("正在输入内容");
  },
  get press_key() {
    return t("正在按键");
  },
  get scroll() {
    return t("正在滚动电脑界面");
  },
  get drag() {
    return t("正在拖动电脑界面");
  },
  get launch_app() {
    return t("正在打开应用");
  },
  get bring_to_front() {
    return t("正在切换应用窗口");
  },
  get verify_state() {
    return t("正在核对界面状态");
  },
  get batch() {
    return t("正在执行电脑操作");
  },
  get execute_script() {
    return t("正在运行电脑脚本");
  },
};

function text(input: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys)
    if (typeof input[key] === "string" && input[key])
      return input[key] as string;
  return undefined;
}
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function fileLabel(
  verb: string,
  fallback: string,
  input: Record<string, unknown>,
) {
  const path = text(input, "path", "file_path", "filePath", "filename");
  const name = path
    ?.replaceAll("\\", "/")
    .split("/")
    .at(-1)
    ?.replace(/\p{Cc}/gu, "")
    .slice(0, 48);
  return name ? `${verb}「${name}」` : fallback;
}
function pageLabel(input: Record<string, unknown>) {
  const address = text(input, "url");
  if (!address) return t("正在打开网页");
  try {
    const url = new URL(address);
    if (["http:", "https:"].includes(url.protocol))
      return t("正在打开 {0}", [url.hostname]);
  } catch {}
  return t("正在打开网页");
}

export function toolActivityLabel(
  original: string,
  originalInput: Record<string, unknown>,
): string {
  let name = original;
  let input = originalInput;
  if (name.toLowerCase() === "mcptoolcall") {
    const tool = text(input, "tool");
    if (tool && text(input, "server") === "domos") {
      name = tool;
      input = record(input.arguments);
    }
  }
  const nativeMcp = /^mcp__([^_]+)__(.+)$/.exec(name);
  if (nativeMcp) {
    if (nativeMcp[1] === "domos") name = nativeMcp[2] ?? name;
    else return t("正在调用应用工具");
  }
  name = name.toLowerCase();
  if (
    name.startsWith("browser_agent_browser_") ||
    name.startsWith("agent_browser_")
  ) {
    const action = name.replace(/^(?:browser_)?agent_browser_/, "");
    if (["open", "navigate", "goto"].includes(action)) return pageLabel(input);
    if (action.startsWith("get_")) return t("正在读取页面信息");
    if (action.startsWith("is_") || action.startsWith("dialog_"))
      return t("正在核对页面状态");
    return browserLabels[action] ?? t("正在操作浏览器");
  }
  const desktopLabel = desktopLabels[name];
  if (desktopLabel) return desktopLabel;
  if (name.startsWith("desktop_"))
    return desktopLabels[name.slice(8)] ?? t("正在操作电脑");
  if (["read", "read_file", "readfile"].includes(name))
    return fileLabel(t("正在读取"), t("正在读取文件"), input);
  if (["write", "write_file"].includes(name))
    return fileLabel(t("正在写入"), t("正在写入文件"), input);
  if (["edit", "apply_patch", "filechange"].includes(name))
    return fileLabel(t("正在修改"), t("正在修改文件"), input);
  if (
    name === "memory_save" &&
    typeof input.revision === "number" &&
    input.revision > 0
  )
    return t("正在更新记忆");
  if (name === "image_generate" && input.recoverRequestId)
    return t("正在恢复图片结果");
  if (name === "image_generate" && input.purpose === "avatar")
    return t("正在生成角色头像");
  if (name === "request_credentials" && !input.connectionId)
    return t("正在查看应用连接");
  if (
    name === "bot_update" &&
    input.name &&
    !input.avatar &&
    !input.resetAvatar
  )
    return t("正在更新伙伴名称");
  if (name === "routine_manage") {
    const actions: Record<string, string> = {
      update: t("修改"),
      pause: t("暂停"),
      resume: t("恢复"),
      run_now: t("运行"),
      delete: t("删除"),
    };
    return t("正在申请{0}例行任务", [
      actions[text(input, "action") ?? ""] ?? t("修改"),
    ]);
  }
  if (name === "mcp_call" && input.method === "tools/list")
    return t("正在读取应用工具目录");
  return toolLabels[name] ?? t("正在使用工具");
}

function approvalLabel(request: NonNullable<ChatView["approvals"]>[number]) {
  if (request.takeover) return t("等你完成接管");
  if (request.credential) return t("等你配置应用连接");
  if (request.draft) return t("等你审阅草稿");
  return request.kind === "question" ? t("等你回答") : t("等你确认");
}

export function executionActivity(
  view: ChatView,
  run: Pick<
    EngineRun,
    "turnId" | "status" | "sessionId" | "inputTurns" | "author"
  >,
  messages = view.messages,
): WorkActivity {
  const activity = view.activity?.find(
    (item) =>
      item.executionId === run.turnId &&
      (run.sessionId === undefined || item.sessionId === run.sessionId),
  );
  const rows = [...messages, ...(view.draft ? [view.draft] : [])].filter(
    (message) =>
      (message.turnId === run.turnId ||
        run.inputTurns?.includes(message.turnId ?? message.id)) &&
      (run.sessionId === undefined ||
        (message.sessionId ?? view.id) === run.sessionId),
  );
  const result: WorkActivity = {
    id: run.turnId,
    label: t("正在工作"),
    working: true,
    botId: activity?.botId ?? run.author?.botId,
    author:
      activity?.author ??
      run.author ??
      rows.find((message) => message.author)?.author,
  };
  const waiting = (label: string, attention = true) => ({
    ...result,
    label,
    working: false,
    attention,
  });
  if (run.status === "stopping") return waiting(t("正在停止"));
  const approval = rows.find(
    (message) =>
      message.approval?.state === "pending" ||
      message.takeover?.state === "waiting" ||
      message.takeover?.state === "controlling",
  );
  if (approval?.takeover) return waiting(t("等你完成接管"));
  if (approval?.approval)
    return waiting(approvalLabel(approval.approval.request));
  if (
    (run.sessionId === undefined || run.sessionId === view.id) &&
    !activity?.author
  ) {
    const request = view.approvals?.[0];
    if (request) return waiting(approvalLabel(request));
  }
  if (activity?.waiting) {
    const text = activity.waiting;
    if (text.includes("接管")) return waiting(t("等你完成接管"));
    if (text.includes("回答")) return waiting(t("等你回答"));
    if (text.includes("确认")) return waiting(t("等你确认"));
    return waiting(t("等待执行"), false);
  }
  if (run.sessionId === undefined || run.sessionId === view.id) {
    if (view.runtime?.compaction === "running")
      return { ...result, label: t("正在整理上下文") };
    if (view.runtime?.retry) return waiting(t("正在等待引擎响应"), false);
  }
  if (activity?.retry) return waiting(t("正在等待引擎响应"), false);
  const results = new Map(
    rows
      .filter((message) => message.toolCallId)
      .map((message) => [message.toolCallId, message]),
  );
  const calls = new Map<
    string,
    { name: string; arguments: Record<string, unknown> }
  >();
  for (const message of rows) {
    if (message.stopped) continue;
    for (const part of message.content)
      if (part.type === "toolCall") {
        const result = results.get(part.id);
        if (
          !result ||
          result.toolStatus === "running" ||
          result.toolStatus === "pending"
        )
          calls.set(part.id, part);
      }
  }
  if (calls.size > 1)
    return { ...result, label: t("正在处理 {0} 项操作", [calls.size]) };
  const call = calls.values().next().value;
  if (call)
    return { ...result, label: toolActivityLabel(call.name, call.arguments) };
  for (let index = rows.length - 1; index >= 0; index--) {
    const message = rows[index];
    if (message?.role !== "assistant" || message.stopped) continue;
    for (const part of message.content.toReversed()) {
      if (part.type === "toolCall") {
        continue;
      }
      if (message.pending && !message.endedAt) {
        if (part.type === "text") return { ...result, label: t("正在回复") };
        if (part.type === "thinking")
          return { ...result, label: t("正在思考") };
      }
    }
  }
  return result;
}

export function chatActivity(
  view: ChatView | null | undefined,
): WorkActivity[] {
  if (!view?.busy) return [];
  const runs = (view.runs ?? []).filter(
    (run) => run.status === "running" || run.status === "stopping",
  );
  const active = new Map<
    string,
    Pick<EngineRun, "turnId" | "status" | "sessionId" | "inputTurns" | "author">
  >(runs.map((run) => [run.turnId, run]));
  for (const item of view.activity ?? []) {
    if (!item.executionId || (!item.processing && !item.waiting)) continue;
    if (
      view.runs?.some(
        (run) =>
          run.turnId === item.executionId &&
          run.status !== "running" &&
          run.status !== "stopping",
      )
    )
      continue;
    if (!active.has(item.executionId))
      active.set(item.executionId, {
        turnId: item.executionId,
        sessionId: item.sessionId,
        status: "running",
      });
  }
  if (
    !active.size &&
    view.activeTurnId &&
    !view.runs?.some((run) => run.turnId === view.activeTurnId)
  )
    return [
      executionActivity(view, { turnId: view.activeTurnId, status: "running" }),
    ];
  return [...active.values()].map((run) => executionActivity(view, run));
}
