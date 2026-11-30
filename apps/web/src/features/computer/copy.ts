import { t } from "@domos/ui/use-locale";
export const computerLabels = {
  state: {
    get running() {
      return t("运行中");
    },
    get stopped() {
      return t("已停止");
    },
    get missing() {
      return t("尚未创建");
    },
    get unavailable() {
      return t("连接不可用");
    },
  },
  boundary: {
    get host() {
      return t("此电脑");
    },
    get application() {
      return t("应用容器");
    },
    get sandbox() {
      return t("独立工作沙箱");
    },
  },
  network: {
    get host() {
      return t("此电脑的网络");
    },
    get none() {
      return t("网络已关闭");
    },
    get restricted() {
      return t("公网出网，阻止内部地址");
    },
    get web() {
      return t("HTTP(S) 代理出网，阻止内部地址");
    },
  },
};
