import { t } from "@domos/ui/use-locale";
export const appsCopy = {
  status: {
    get configured() {
      return t("已配置");
    },
    get ready() {
      return t("可用");
    },
    get authorization_required() {
      return t("待授权");
    },
    get failed() {
      return t("检查失败");
    },
  },
  get readError() {
    return t("连接读取失败，请重试。");
  },
  get nativeReadError() {
    return t("原生连接读取失败，请重试。");
  },
  get secretHint() {
    return t("留空保留已有配置和凭据。填写新配置会替换它们。");
  },
};

export function nativeMcpNotice(
  catalog: import("@domos/agent/harness/types").EngineMcpCatalog,
) {
  const labels = {
    complete: "",
    partial: t("部分目录读取失败"),
    failed: t("原生目录读取失败"),
    unsupported: t("此 Harness 尚未提供目录接口"),
  };
  return [
    labels[catalog.status],
    ...catalog.errors.map((error) => error.message),
  ]
    .filter(Boolean)
    .join("。 ");
}

export function nativeMcpStatus(
  item: import("@domos/agent/harness/types").EngineMcpCatalog["items"][number],
) {
  const states: Record<string, string> = {
    connected: t("已连接"),
    pending: t("等待连接"),
    connecting: t("连接中"),
    disabled: t("已停用"),
    disconnected: t("连接已断开"),
    failed: t("连接失败"),
    "needs-auth": t("需要授权"),
    needs_auth: t("需要授权"),
    needs_client_registration: t("需要客户端注册"),
    unknown: t("连接状态未知"),
  };
  return [
    item.enabled === null
      ? t("启用状态未知")
      : item.enabled
        ? t("已启用")
        : t("已停用"),
    states[item.status] ?? t("原生状态：{0}", [item.status]),
    item.authStatus ? t("认证：{0}", [item.authStatus]) : "",
    item.error,
  ]
    .filter(Boolean)
    .join(" · ");
}
