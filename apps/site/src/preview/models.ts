const openai = [
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6-astra",
  "gpt-6.1-sol",
  "gpt-6.1-terra",
  "gpt-6-luna",
  "gpt-5.3-codex",
  "gpt-5.2-codex",
];
const anthropic = [
  "claude-fable-5-2",
  "claude-fable-5-1",
  "claude-opus-5-5",
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
  "claude-opus-4-6",
  "claude-sonnet-4-6",
  "claude-haiku-4-5",
];
const google = [
  "gemini-4-carbon",
  "gemini-4-argon",
  "gemini-3.1-pro",
  "gemini-3-flash",
];

export const modelCatalog = [
  { id: "codex", name: "codex", models: openai },
  { id: "claude", name: "claude", models: anthropic },
  {
    id: "opencode",
    name: "opencode",
    models: [...openai, ...anthropic, ...google],
  },
  {
    id: "cursor",
    name: "cursor",
    models: ["auto", ...anthropic, ...openai, ...google],
  },
  { id: "pi", name: "pi", models: [...anthropic, ...openai, ...google] },
  { id: "antigravity", name: "antigravity", models: [...google, ...anthropic] },
].map((provider) => ({
  ...provider,
  models: provider.models.map((id) => ({ id, name: id })),
}));
