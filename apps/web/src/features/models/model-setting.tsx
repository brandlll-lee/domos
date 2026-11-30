import type { EngineConfig } from "@domos/agent/harness/types";
import { EngineMark } from "@domos/ui/avatar";
import { Button } from "@domos/ui/controls";
import { Disclosure } from "@domos/ui/disclosure";
import { TextField } from "@domos/ui/field";
import { Loading } from "@domos/ui/loading";
import { ModelSelector } from "@domos/ui/model-selector";
import { ChoicePicker, SearchPicker } from "@domos/ui/picker";
import { SettingRow } from "@domos/ui/setting-row";
import { StartupPages } from "@domos/ui/startup";
import { t, useLocale } from "@domos/ui/use-locale";
import { useEffect, useState } from "react";
import { client } from "../../client.ts";
import { useErrorNotice } from "../notices.tsx";
import { useSettings } from "../settings/context.ts";
import { Effort } from "./effort.tsx";
import { useModelSettings } from "./model-state.ts";
import { useVisibility } from "./use-visibility.ts";

export function ModelSetting({
  botId,
  connected,
  disabled,
  onBusyChange,
  setupProvider,
  connectionOnly = false,
  onboarding,
}: {
  botId: number;
  setupProvider?: string;
  connectionOnly?: boolean;
  onboarding?: {
    computer: string;
    bot: string;
    onReady: () => Promise<void>;
    onBack: () => void;
    onDefer: () => void;
  };
  connected: boolean;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  useLocale();
  const settings = useSettings();
  const visibility = useVisibility(connected);
  const {
    store,
    profile,
    selected,
    saving,
    error: saveError,
  } = useModelSettings(botId);
  const [config, setConfig] = useState<EngineConfig>(
    () =>
      (setupProvider
        ? (store.snapshot().choices[setupProvider] ?? {
            provider: setupProvider,
            model: null,
          })
        : selected) ?? { provider: "pi", model: null },
  );
  const connection = store.connection(config);
  const setConnection = (
    value: Awaited<ReturnType<typeof client.engines.inspect>>,
  ) => store.remember(config, value);
  const [login, setLogin] =
    useState<Awaited<ReturnType<typeof client.engines.loginState>>>();
  const model = (
    connection?.models ??
    profile?.catalog.find((item) => item.id === config.provider)?.models
  )?.find((item) => item.id === config.model);
  const controls = model?.effort
    ? { options: [model.effort] }
    : connection && "controls" in connection
      ? connection.controls
      : undefined;
  const [code, setCode] = useState("");
  const [account, setAccount] = useState("");
  const [method, setMethod] = useState("0");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [args, setArgs] = useState("[]");
  const [open, setOpen] = useState(false);
  const [configuring, setConfiguring] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const busy = Boolean(busyAction);
  const [error, setError] = useState("");
  useErrorNotice(onboarding ? "" : error || saveError);
  useEffect(() => {
    if (!connected) return;
    let current = true;
    void store.load().then(
      () => {
        if (!current) return;
        const next = store.snapshot().selected;
        if (next && (!setupProvider || next.provider === setupProvider)) {
          setConfig(next);
          setArgs(JSON.stringify(next.args ?? []));
        }
      },
      (cause) => {
        if (current) setError(cause.message);
      },
    );
    return () => {
      current = false;
    };
  }, [connected, store, setupProvider]);
  useEffect(() => {
    onBusyChange?.(busy || saving || login?.state === "waiting");
    return () => onBusyChange?.(false);
  }, [busy, saving, login?.state, onBusyChange]);
  async function run(label: string, action: () => Promise<unknown>) {
    setBusyAction(label);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("操作未完成。"));
    } finally {
      setBusyAction("");
    }
  }
  async function inspect() {
    let selected = config;
    if (config.provider === "acp") {
      try {
        const parsed: unknown = JSON.parse(args);
        if (
          !Array.isArray(parsed) ||
          parsed.some((value) => typeof value !== "string")
        )
          throw new Error();
        selected = { ...config, args: parsed };
      } catch {
        throw new Error(t("启动参数必须是 JSON 字符串数组。"));
      }
    }
    setConfig(selected);
    await store.inspect(selected, settings.admin, true);
  }
  async function save(next: EngineConfig, close = true) {
    next = { ...next, approvalMode: store.snapshot().selected?.approvalMode };
    if (!profile) return;
    next = { ...next, command: connection?.path ?? next.command };
    if (connection) store.remember(next, connection);
    setConfig(next);
    if (close) setOpen(false);
    await store.save(next, settings.admin);
    if (!onboarding && store.snapshot().error)
      setConfig(store.snapshot().selected ?? next);
  }
  const loaded = Boolean(profile);
  useEffect(() => {
    if (!connected || !loaded || config.provider === "acp") return;
    let current = true;
    void store.inspect(config, settings.admin).then(
      () => {},
      (cause) => {
        if (current) setError(cause.message);
      },
    );
    return () => {
      current = false;
    };
  }, [connected, loaded, store, config, settings.admin]);
  useEffect(() => {
    if (login?.state !== "waiting") return;
    let current = true;
    const timer = setInterval(() => {
      void client.engines
        .loginState({ botId })
        .then(async (next) => {
          if (!current) return;
          setLogin(next);
          if (next?.state === "done") {
            setCode("");
            if (current) await store.inspect(config, settings.admin, true);
          }
        })
        .catch((error) => {
          if (current) setError(error.message);
        });
    }, 1000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [login?.state, botId, config, store, settings.admin]);
  const locked = Boolean(disabled || profile?.busy || busy || !settings.admin);
  const providers = (profile?.providers ?? []).filter(
    (provider) => settings.admin || provider.id === profile?.config.provider,
  );
  const accounts =
    connection && "accounts" in connection
      ? (connection.accounts?.providers ?? [])
      : [];
  const methods =
    accounts.find((provider) => provider.id === account)?.methods ?? [];
  function field({
    items,
    key,
    ...props
  }: Parameters<typeof TextField>[0] & {
    items?: { value: string; label: string }[];
    key?: string;
  }) {
    return items ? (
      <ChoicePicker key={key} disabled={locked} {...props} items={items} />
    ) : (
      <TextField key={key} disabled={locked} {...props} />
    );
  }
  function action(
    label: string,
    callback: () => Promise<unknown>,
    blocked = false,
  ) {
    return (
      <Button
        variant="secondary"
        size="small"
        disabled={locked || blocked}
        pending={busyAction === label}
        onClick={() => void run(label, callback)}
      >
        {label}
      </Button>
    );
  }
  const nativeProvider = profile?.providers.find(
    (item) => item.id === config.provider,
  );
  const configuration = (
    <div className="model-selector-connection">
      {!setupProvider && (
        <Button
          variant="ghost"
          size="small"
          disabled={busy || login?.state === "waiting"}
          onClick={() => setConfiguring(false)}
        >
          {t("返回模型")}
        </Button>
      )}
      {(config.provider === "acp" ||
        connection?.version ||
        connection?.path) && (
        <Disclosure
          label={t("高级配置")}
          open={config.provider === "acp" && !connectionOnly ? true : undefined}
        >
          {config.provider === "acp" && (
            <>
              {field({
                label: t("程序路径"),
                value: config.command ?? "",
                onValueChange: (command) => setConfig({ ...config, command }),
              })}
              {field({
                label: t("启动参数"),
                value: args,
                onValueChange: setArgs,
              })}
            </>
          )}
          {connection?.version && (
            <SettingRow title={t("版本")}>{connection.version}</SettingRow>
          )}
          {connection?.path && (
            <SettingRow title={t("程序路径")}>
              <span className="detail-note">{connection.path}</span>
            </SettingRow>
          )}
        </Disclosure>
      )}
      {config.provider === "opencode" && (
        <>
          <SearchPicker
            label={t("模型提供方")}
            placeholder={t("选择提供方")}
            searchLabel={t("搜索提供方")}
            emptyLabel={t("没有匹配的提供方")}
            value={account}
            onValueChange={(value) => {
              setAccount(value);
              setMethod("0");
              setInputs({});
            }}
            items={accounts.map((provider) => ({
              value: provider.id,
              label: provider.name,
            }))}
            disabled={locked || login?.state === "waiting"}
          />
          {field({
            label: t("登录方式"),
            value: method,
            onValueChange: setMethod,
            items: methods.map((method, index) => ({
              value: String(index),
              label: method.label,
            })),
            disabled: locked || login?.state === "waiting",
          })}
          {methods[Number(method)]?.prompts
            ?.filter(
              (prompt) =>
                !prompt.when ||
                (prompt.when.op === "eq"
                  ? inputs[prompt.when.key] === prompt.when.value
                  : inputs[prompt.when.key] !== prompt.when.value),
            )
            .map((prompt) =>
              field({
                key: prompt.key,
                label: prompt.message,
                value: inputs[prompt.key] ?? "",
                items:
                  prompt.type === "select" ? (prompt.options ?? []) : undefined,
                onValueChange: (value) =>
                  setInputs({ ...inputs, [prompt.key]: value }),
              }),
            )}
        </>
      )}
      <div className="dialog-actions">
        {(connectionOnly ||
          !setupProvider ||
          config.provider === "acp" ||
          error ||
          (connection?.ready &&
            !connection.models.length &&
            connection.authenticated)) &&
          action(t("检查连接"), () => inspect())}
        {settings.admin && config.provider !== "acp" && (
          <>
            {nativeProvider?.installable &&
              (!setupProvider || (connection && !connection.ready)) &&
              action(
                setupProvider
                  ? t("下载并继续")
                  : connection?.ready
                    ? t("下载独立版本")
                    : t("下载"),
                async () => {
                  const installed = await client.engines.install({
                    botId,
                    config,
                  });
                  setConfig(installed.config);
                  setConnection(installed.connection);
                  store.remember(installed.config, installed.connection);
                },
              )}
            {nativeProvider?.login &&
              (!setupProvider ||
                (connection?.ready && !connection.authenticated)) &&
              action(
                t("登录"),
                async () =>
                  setLogin(
                    await client.engines.login({
                      botId,
                      providerId: account || undefined,
                      method: Number(method),
                      inputs,
                      config: {
                        ...config,
                        command: connection?.path ?? config.command,
                      },
                    }),
                  ),
                login?.state === "waiting" ||
                  (config.provider === "opencode" && !account),
              )}
          </>
        )}
        {!connectionOnly &&
          connection?.authenticated &&
          !connection.models.length &&
          action(t("使用默认模型"), () => save({ ...config, model: null }))}
      </div>
      {login && (
        <div className="detail-stack">
          {login.state !== "waiting" && (
            <p role="status">
              {login.state === "done" ? t("已登录") : t("登录未完成")}
            </p>
          )}
          {login.url && (
            <a href={login.url} target="_blank" rel="noreferrer">
              {t("打开登录页面")}
            </a>
          )}
          {login.code && <code>{login.code}</code>}
          {login.instructions && (
            <p className="detail-note">{login.instructions}</p>
          )}
          {login.prompt &&
            field({
              label: login.prompt,
              value: code,
              onValueChange: setCode,
              type: login.secret ? "password" : "text",
              items: login.options?.map((value) => ({
                value,
                label: value,
              })),
              disabled: busy,
            })}
          <div className="dialog-actions">
            {login.prompt &&
              action(t("继续"), () =>
                client.engines.answerLogin({ botId, code }),
              )}
            {action(t("检查登录"), async () => {
              setLogin(await client.engines.loginState({ botId }));
              await inspect();
            })}
            {action(t("取消"), async () => {
              await client.engines.cancelLogin({ botId });
              setLogin(null);
            })}
          </div>
        </div>
      )}
    </div>
  );
  if (onboarding) {
    const models = (
      connection?.models ??
      profile?.catalog.find((item) => item.id === config.provider)?.models ??
      []
    ).filter((model) => visibility.visible(config.provider, model.id));
    const available = Boolean(connection?.ready && connection.authenticated);
    const provider = {
      id: config.provider,
      name: nativeProvider?.name ?? config.provider,
      status: connection?.message ?? t("正在检查连接…"),
    };
    return (
      <StartupPages
        page={available ? "model" : "connection"}
        computer={onboarding.computer}
        bot={onboarding.bot}
        provider={provider}
        status={login?.state === "waiting" ? t("等待登录…") : provider.status}
        error={error || saveError}
        busy={Boolean(
          busy || saving || profile?.busy || login?.state === "waiting",
        )}
        models={
          models.length
            ? models.map((model) => ({ value: model.id, label: model.name }))
            : available
              ? [{ value: "", label: t("原生默认模型") }]
              : []
        }
        model={config.model ?? ""}
        onModel={(model) => setConfig({ ...config, model, options: undefined })}
        connectionActions={
          !login &&
          connection?.ready &&
          nativeProvider?.login &&
          config.provider !== "opencode" &&
          config.provider !== "acp"
            ? undefined
            : configuration
        }
        onAction={(action) => {
          if (action === "back") onboarding.onBack();
          if (action === "defer") onboarding.onDefer();
          if (action === "check") void run(t("检查登录"), inspect);
          if (action === "connect")
            void run(t("打开登录"), async () =>
              setLogin(
                await client.engines.login({
                  botId,
                  config: {
                    ...config,
                    command: connection?.path ?? config.command,
                  },
                  providerId: account || undefined,
                  method: Number(method),
                  inputs,
                }),
              ),
            );
          if (action === "save-model")
            void run(t("保存模型"), async () => {
              await save(config);
              await store.flush();
              await onboarding.onReady();
            });
        }}
      />
    );
  }
  if (setupProvider) {
    const models = (
      connection?.models ??
      profile?.catalog.find((item) => item.id === config.provider)?.models ??
      []
    ).filter((model) => visibility.visible(config.provider, model.id));
    return (
      <div className="setup-connection">
        {!connectionOnly && (
          <div className="setup-provider-name">
            <EngineMark provider={config.provider} />
            {providers.find((item) => item.id === config.provider)?.name}
          </div>
        )}
        {!connection && !error && <Loading label={t("正在检查连接")} inline />}
        {login?.state === "waiting" && <p role="status">{t("等待登录…")}</p>}
        {!connectionOnly && models.length > 0 && (
          <SearchPicker
            label={t("模型")}
            searchLabel={t("搜索模型")}
            placeholder={t("选择模型")}
            emptyLabel={t("没有可用模型")}
            value={config.model ?? ""}
            items={models.map((model) => ({
              value: model.id,
              label: `${providers.find((item) => item.id === config.provider)?.name} · ${model.name}`,
            }))}
            disabled={Boolean(disabled || profile?.busy || busy || saving)}
            onValueChange={(model) =>
              void save({ ...config, model, options: undefined })
            }
          />
        )}
        {!connectionOnly &&
        connection?.authenticated &&
        models.length > 0 &&
        !login ? (
          <Disclosure label={t("连接设置")}>{configuration}</Disclosure>
        ) : (
          configuration
        )}
        {saving && <Loading label={t("正在保存模型")} inline />}
      </div>
    );
  }
  return (
    <SettingRow title={t("运行模型")}>
      <ModelSelector
        open={open}
        onOpenChange={setOpen}
        providers={providers.map((item) => ({
          ...item,
          icon: <EngineMark provider={item.id} />,
          configured: item.id === profile?.config.provider && profile.prepared,
        }))}
        provider={config.provider}
        onProviderChange={(provider) => {
          setError("");
          setConfig(
            store.snapshot().choices[provider] ?? { provider, model: null },
          );
          setConfiguring(provider === "acp");
          setLogin(null);
        }}
        models={(
          connection?.models ??
          profile?.catalog.find((item) => item.id === config.provider)
            ?.models ??
          []
        ).filter((model) => visibility.visible(config.provider, model.id))}
        value={selected?.model ?? ""}
        label={
          profile?.catalog
            .find((item) => item.id === selected?.provider)
            ?.models.find((item) => item.id === selected?.model)?.name ??
          selected?.model ??
          t("选择连接和模型")
        }
        loading={!profile}
        disabled={Boolean(disabled)}
        busy={busy || login?.state === "waiting"}
        error={error || saveError}
        onSelect={(model) =>
          void save({ ...config, model, options: undefined })
        }
        version={connection?.version}
        status={connection ? connection.message : ""}
        onConfigure={settings.admin ? () => setConfiguring(true) : undefined}
        notice={
          busy ? (
            <Loading label={t("正在保存")} inline />
          ) : settings.admin ? (
            <Button
              variant="ghost"
              size="small"
              disabled={locked}
              onClick={() => setConfiguring(true)}
            >
              {t("配置连接")}
            </Button>
          ) : (
            <p className="detail-note">{t("账号和程序由管理员配置。")}</p>
          )
        }
        configuration={configuring ? configuration : undefined}
        effort={controls?.options
          .filter((item) => item.kind === "effort")
          .map((control) => (
            <Effort
              key={control.id}
              control={{
                ...control,
                value: config.options?.[control.id] ?? "",
              }}
              disabled={locked}
              onChange={(value) =>
                void (() => {
                  const options = { ...config.options };
                  if (value) options[control.id] = value;
                  else delete options[control.id];
                  return save({ ...config, options }, false);
                })()
              }
            />
          ))}
      />
    </SettingRow>
  );
}
