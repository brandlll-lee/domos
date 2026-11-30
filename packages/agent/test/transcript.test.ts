import { expect, test } from "vitest";
import type { ChatView } from "../src/chat-view.ts";
import type { ChatContent, ChatMessage } from "../src/messages.ts";
import { chatTranscript } from "../src/transcript.ts";

function message(
  role: ChatMessage["role"],
  turnId: string,
  content: ChatContent[],
  fields: Partial<ChatMessage> = {},
): ChatMessage {
  const id = crypto.randomUUID();
  return {
    id,
    turnId,
    role,
    stopped: false,
    content: content.map((part, index) => ({ ...part, key: `${id}:${index}` })),
    ...fields,
  };
}

function view(
  messages: ChatMessage[],
  fields: Partial<ChatView> = {},
): ChatView {
  return {
    id: 1,
    model: null,
    instructions: "",
    messages,
    draft: null,
    activeTurnId: null,
    busy: false,
    failed: false,
    tools: [],
    ...fields,
  };
}

test("link cards retain their authored content and position during active work", () => {
  const card = message("assistant", "turn", [], {
    id: "link",
    timestamp: 200,
    cursor: "9:0",
    link: {
      url: "https://example.com/report",
      label: "查看结果",
      body: "结果已保存。",
    },
    author: { botId: 2, name: "Reviewer", avatar: "reviewer" },
  });
  const before = message(
    "assistant",
    "turn",
    [{ type: "text", text: "准备好了。" }],
    { timestamp: 100, cursor: "10:0" },
  );
  const after = message(
    "assistant",
    "turn",
    [{ type: "text", text: "我会继续检查。" }],
    { timestamp: 300, cursor: "11:0" },
  );
  const state = view([card, before, after], {
    busy: true,
    activeTurnId: "turn",
  });
  const items = chatTranscript(state);
  expect(items.map((item) => item.id)).toEqual([before.id, card.id, after.id]);
  expect(items[1]).toMatchObject({
    kind: "message",
    message: { link: card.link, author: card.author },
  });
  expect(chatTranscript({ ...state, busy: false, activeTurnId: null })).toEqual(
    items,
  );
});

test("Agent mode streams active text while IM waits for confirmed messages", () => {
  const partial = message(
    "assistant",
    "turn",
    [
      { type: "text", text: "Checking the" },
      { type: "thinking", thinking: "Private reasoning" },
    ],
    { pending: true, id: "partial" },
  );
  const state = view([partial], {
    busy: true,
    activeTurnId: "turn",
    runs: [
      {
        turnId: "turn",
        provider: "pi",
        model: "test",
        startedAt: 1,
        status: "running",
      },
    ],
  });
  expect(chatTranscript(state)).toEqual([]);
  expect(chatTranscript(state, { streaming: true })).toMatchObject([
    {
      id: "partial",
      message: {
        pending: true,
        content: [{ type: "text", text: "Checking the" }],
      },
    },
  ]);
  expect(
    chatTranscript(
      { ...state, messages: [], draft: partial },
      { streaming: true },
    ),
  ).toHaveLength(1);
  expect(
    chatTranscript({ ...state, draft: partial }, { streaming: true }),
  ).toHaveLength(1);
  expect(
    chatTranscript(
      { ...state, activeTurnId: null, busy: false, runs: [] },
      { streaming: true },
    ),
  ).toEqual([]);
  expect(
    chatTranscript(
      { ...state, messages: [{ ...partial, hidden: true }] },
      { streaming: true },
    ),
  ).toEqual([]);
  expect(
    chatTranscript(
      { ...state, messages: [{ ...partial, parentId: "child" }] },
      { streaming: true },
    ),
  ).toEqual([]);
});

test("complete replies arrive during work while partial text and tools stay private", () => {
  const messages = [
    message("user", "turn", [{ type: "text", text: "Prepare a report" }]),
    message(
      "assistant",
      "turn",
      [
        { type: "thinking", thinking: "Private reasoning" },
        { type: "text", text: "I will check the source." },
        {
          type: "toolCall",
          id: "call",
          name: crypto.randomUUID(),
          arguments: {},
        },
      ],
      { stopReason: "toolUse" },
    ),
    message("toolResult", "turn", [{ type: "text", text: "Private output" }], {
      toolStatus: "failed",
    }),
    message("assistant", "turn", [
      { type: "text", text: "The source is ready." },
    ]),
    message("assistant", "turn", [{ type: "text", text: "Incomplete" }], {
      pending: true,
    }),
  ];
  const original = structuredClone(messages);
  const items = chatTranscript(
    view(messages, {
      activeTurnId: "turn",
      busy: true,
      draft: message("assistant", "turn", [
        { type: "text", text: "Another draft" },
      ]),
    }),
  );
  expect(items).toMatchObject([
    { kind: "message", message: { role: "user" } },
    {
      kind: "message",
      message: {
        content: [{ type: "text", text: "I will check the source." }],
      },
    },
    {
      kind: "message",
      message: { content: [{ type: "text", text: "The source is ready." }] },
    },
  ]);
  expect(messages).toEqual(original);
});

test("complete replies survive later failure and stopped drafts stay hidden", () => {
  for (const status of ["failed", "stopped"] as const) {
    const items = chatTranscript(
      view([
        message("user", "turn", [{ type: "text", text: "Task" }]),
        message("assistant", "turn", [{ type: "text", text: "First result" }], {
          pending: false,
        }),
        message("assistant", "turn", [{ type: "text", text: "Draft" }], {
          pending: true,
          stopped: true,
        }),
        message(
          "assistant",
          "turn",
          [],
          status === "failed"
            ? { stopReason: "error", error: "Connection lost" }
            : { stopped: true, stopReason: "aborted" },
        ),
      ]),
    );
    expect(items).toMatchObject([
      { kind: "message", message: { role: "user" } },
      { kind: "message", message: { content: [{ text: "First result" }] } },
      ...(status === "failed" ? [{ kind: "notice", id: "turn", status }] : []),
    ]);
  }
});

test("task failures use the runtime error and tool errors can recover", () => {
  const messages = [
    message("user", "turn", []),
    message("toolResult", "turn", [], { toolStatus: "failed", isError: true }),
    message("assistant", "turn", [{ type: "text", text: "Recovered" }]),
  ];
  expect(chatTranscript(view(messages)).map((item) => item.kind)).toEqual([
    "message",
    "message",
  ]);
  expect(
    chatTranscript(
      view(messages, { failed: true, error: "Connection lost" }),
    ).at(-1),
  ).toEqual({
    kind: "notice",
    id: "turn",
    status: "failed",
    error: "Connection lost",
  });
  expect(
    chatTranscript(
      view(messages.slice(0, 1), { activeTurnId: "turn", busy: true }),
    ),
  ).toHaveLength(1);
});

test("saved product notices remain visible without exposing raw tool output", () => {
  const notice = { text: "已创建定时　◷　晚间简报" };
  const saved = message(
    "toolResult",
    "turn",
    [{ type: "text", text: "Raw result" }],
    { notice },
  );
  const original = structuredClone(saved);
  expect(chatTranscript(view([saved]))).toMatchObject([
    {
      kind: "message",
      id: saved.id,
      message: { role: "assistant", content: [], notice },
    },
  ]);
  expect(saved).toEqual(original);
  expect(chatTranscript(view([{ ...saved, isError: true }]))).toEqual([]);
  expect(chatTranscript(view([{ ...saved, hidden: true }]))).toEqual([]);
});

test("delivered files retain their first receipt during work, completion, failure and stop", () => {
  const file = { id: "file", name: "report.txt", size: 12, path: "report.txt" };
  const messages = [
    message("user", "turn", []),
    message("toolResult", "turn", [], { attachments: [file] }),
    message("assistant", "turn", [{ type: "text", text: "Result" }], {
      attachments: [file],
    }),
  ];
  const expected = [
    { kind: "message", message: { role: "user" } },
    { kind: "attachments", id: messages[1]?.id, files: [file] },
    {
      kind: "message",
      message: { content: [{ text: "Result" }], attachments: [] },
    },
  ];
  for (const state of [
    { activeTurnId: "turn", busy: true },
    {},
    { failed: true },
  ]) {
    const items = chatTranscript(view(messages, state));
    expect(items.slice(0, 3)).toMatchObject(expected);
  }
  expect(
    chatTranscript(
      view([...messages, message("assistant", "turn", [], { stopped: true })]),
    ),
  ).toMatchObject(expected);
});

test("unconfirmed, failed, hidden and delegated tool files stay out of chat", () => {
  const file = { id: "file", name: "report.txt", size: 12, path: "report.txt" };
  for (const fields of [
    { pending: true },
    { stopped: true },
    { isError: true },
    { toolStatus: "running" as const },
    { toolStatus: "failed" as const },
    { hidden: true },
    { parentId: "internal-task" },
  ])
    expect(
      chatTranscript(
        view([
          message("toolResult", "turn", [], { attachments: [file], ...fields }),
        ]),
      ),
    ).toEqual([]);
});

test("complete product messages and questions arrive immediately", () => {
  const messages = [
    message("user", "turn", []),
    message("toolResult", "turn", [], {
      delivery: { text: "Checking sources" },
    }),
    message("toolResult", "turn", [], {
      delivery: { text: "Which folder?", kind: "question" },
    }),
  ];
  const items = chatTranscript(
    view(messages, { activeTurnId: "turn", busy: true }),
  );
  expect(items).toMatchObject([
    { kind: "message", message: { role: "user" } },
    { kind: "message", message: { content: [{ text: "Checking sources" }] } },
    { kind: "message", message: { content: [{ text: "Which folder?" }] } },
  ]);
  expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
});

test("adjacent delivered files form one gallery within their turn", () => {
  const author = { botId: 7, name: "Reviewer", avatar: "reviewer" };
  const first = { id: "first", name: "first.png", path: "first.png", size: 12 };
  const second = {
    id: "second",
    name: "second.png",
    path: "second.png",
    size: 12,
  };
  const messages = [
    message("toolResult", "turn", [], { attachments: [first], author }),
    message("toolResult", "turn", [], { attachments: [second] }),
    message("assistant", "turn", [{ type: "text", text: "Images ready" }]),
    message("toolResult", "next", [], { attachments: [first] }),
    message("toolResult", "another", [], { attachments: [second] }),
  ];
  const original = structuredClone(messages);
  expect(chatTranscript(view(messages))).toMatchObject([
    {
      kind: "attachments",
      id: messages[0]?.id,
      files: [first, second],
      author,
    },
    { kind: "message" },
    { kind: "attachments", files: [first] },
    { kind: "attachments", files: [second] },
  ]);
  expect(messages).toEqual(original);
});

test("takeover cards remain visible while waiting and after expiry", () => {
  for (const state of ["waiting", "expired"] as const) {
    const card = message(
      "assistant",
      "turn",
      [{ type: "text", text: "Take over" }],
      {
        pending: state === "waiting",
        stopped: state === "expired",
        takeover: {
          id: "request",
          computerId: "bound",
          revision: 1,
          service: "browser",
          state,
        },
      },
    );
    expect(chatTranscript(view([card]))).toEqual([
      { kind: "message", id: card.id, message: card },
    ]);
  }
});

test("question and permission records remain in the transcript in all states", () => {
  for (const kind of ["question", "permission"] as const)
    for (const state of ["pending", "answered", "denied", "expired"] as const) {
      const card = message("assistant", "turn", [], {
        pending: state === "pending",
        stopped: state === "expired",
        approval: {
          request: { id: "request", kind, title: "Confirm", detail: "" },
          state,
        },
      });
      expect(chatTranscript(view([card]))).toMatchObject([
        { kind: "message", message: card },
      ]);
    }
});

test("saved questions keep their receipt order between progress and final text", () => {
  const progress = message(
    "assistant",
    "turn",
    [{ type: "text", text: "Checking" }],
    { receivedAt: 10, timestamp: 25 },
  );
  const card = message("assistant", "turn", [], {
    timestamp: 20,
    approval: {
      request: { id: "q", kind: "question", title: "Choose", detail: "" },
      state: "answered",
    },
  });
  const final = message("assistant", "turn", [{ type: "text", text: "Done" }], {
    receivedAt: 30,
    timestamp: 30,
  });
  expect(
    chatTranscript(view([card, progress, final])).map((item) => item.id),
  ).toEqual([progress.id, card.id, final.id]);
});

test("successive questions retain the first text position after the turn is stored", () => {
  const progress = message(
    "assistant",
    "turn",
    [{ type: "text", text: "I will show four landscapes." }],
    { receivedAt: 10, timestamp: 14, cursor: "13701:0" },
  );
  const questions = [20, 30].map((timestamp, index) =>
    message("assistant", "turn", [], {
      timestamp,
      cursor: `${13619 + index}:0`,
      approval: {
        request: {
          id: `question-${index}`,
          kind: "question",
          title: "Choose a landscape",
          detail: "",
          requestedAt: timestamp,
        },
        state: "pending",
      },
    }),
  );
  const final = message("assistant", "turn", [{ type: "text", text: "Done" }], {
    receivedAt: 40,
    timestamp: 50,
  });
  const expected = [progress.id, ...questions.map((question) => question.id)];
  for (const state of ["pending", "answered", "denied", "expired"] as const) {
    const cards = questions.map((question) => {
      if (!question.approval) throw new Error("Question required");
      return {
        ...question,
        approval: { ...question.approval, state },
        pending: state === "pending",
        stopped: state === "expired",
      };
    });
    expect(
      chatTranscript(view([progress, ...cards], { busy: true })).map(
        (item) => item.id,
      ),
    ).toEqual(expected);
    expect(
      chatTranscript(view([...cards, progress, final])).map((item) => item.id),
    ).toEqual([...expected, final.id]);
  }
});

test("text deliveries and attachments use the same receipt order as questions", () => {
  const files = message("toolResult", "turn", [], {
    receivedAt: 10,
    timestamp: 10,
    delivery: { text: "Reference material" },
    attachments: [
      { id: "file", name: "reference.pdf", size: 12, path: "reference.pdf" },
    ],
  });
  const card = message("assistant", "turn", [], {
    timestamp: 20,
    approval: {
      request: { id: "q", kind: "question", title: "Choose", detail: "" },
      state: "answered",
    },
  });
  expect(
    chatTranscript(view([card, files])).map((item) => [item.kind, item.id]),
  ).toEqual([
    ["message", files.id],
    ["attachments", files.id],
    ["message", card.id],
  ]);
});

test("equal and missing receipt times keep their existing record order", () => {
  const untimed = message("assistant", "turn", [
    { type: "text", text: "Earlier" },
  ]);
  const first = message(
    "assistant",
    "turn",
    [{ type: "text", text: "First" }],
    { receivedAt: 10 },
  );
  const second = message(
    "assistant",
    "turn",
    [{ type: "text", text: "Second" }],
    { receivedAt: 10 },
  );
  const following = message("assistant", "turn", [
    { type: "text", text: "Following" },
  ]);
  const messages = [untimed, first, second, following];
  const original = structuredClone(messages);
  expect(chatTranscript(view(messages)).map((item) => item.id)).toEqual(
    messages.map((message) => message.id),
  );
  expect(messages).toEqual(original);
});

test("repeated file receipts appear once per turn", () => {
  const file = { id: "same", name: "report.txt", path: "report.txt", size: 1 };
  expect(
    chatTranscript(
      view([
        message("toolResult", "turn", [], { attachments: [file, file] }),
        message("toolResult", "turn", [], { attachments: [file] }),
      ]),
    ),
  ).toMatchObject([{ kind: "attachments", files: [file] }]);
});

test("routine projection hides scheduled input and quiet files but preserves questions and ordinary chat", async () => {
  const { applyRoutineDelivery } = await import(
    "../src/work/routine-delivery.ts"
  );
  const input = message("user", "monitor", [{ type: "text", text: "Check" }], {
    requestId: "run-request",
  });
  const reply = message("assistant", "monitor", [
    { type: "text", text: "Checking" },
  ]);
  const ordinary = message("user", "next", [
    { type: "text", text: "My question" },
  ]);
  const approval = message("assistant", "monitor", [], {
    approval: {
      request: {
        id: "permission",
        title: "Allow?",
        detail: "Scope",
        kind: "permission",
      },
      state: "pending",
    },
  });
  const snapshot = view([input, reply, approval, ordinary], {
    activeTurnId: "monitor",
    processing: true,
  });
  const run = {
    id: "run",
    requestId: "run-request",
    turnId: "monitor",
    title: "Check",
    scheduledAt: 123,
    delivery: "conditional",
    status: "running",
  } as import("../src/work/routine-state.ts").RoutineRun;
  applyRoutineDelivery(snapshot, [run]);
  const items = chatTranscript(snapshot);
  expect(items.map((item) => item.id)).toEqual([approval.id, ordinary.id]);
  expect(snapshot.processing).toBe(false);
  run.status = "done";
  run.delivered = true;
  run.report = {
    notify: true,
    text: "New release",
    summary: "v2",
    key: "release/v2",
  };
  snapshot.messages.push(
    message("assistant", "monitor", [{ type: "text", text: "New release" }], {
      id: "routine-result:run",
      routine: { runId: "run", title: "Check", scheduledAt: 123 },
    }),
  );
  applyRoutineDelivery(snapshot, [run]);
  applyRoutineDelivery(snapshot, [run]);
  expect(
    chatTranscript(snapshot).filter((item) => item.id === "routine-result:run"),
  ).toHaveLength(1);
  expect(
    chatTranscript(snapshot).find((item) => item.id === "routine-result:run"),
  ).toMatchObject({
    message: { routine: { title: "Check", scheduledAt: 123 } },
  });
});
