import { t } from "@domos/ui/use-locale";
export const chatCopy = {
  get conversations() {
    return t("联系人");
  },
  get search() {
    return t("搜索联系人和聊天记录");
  },
  get searchEmpty() {
    return t("没有找到联系人");
  },
  get skip() {
    return t("跳到对话");
  },
  get connected() {
    return t("已连接");
  },
  get reconnecting() {
    return t("正在重连…");
  },
  get connecting() {
    return t("正在连接…");
  },
  get loading() {
    return t("正在加载对话…");
  },
  get message() {
    return t("消息");
  },
  placeholder: (name: string) => t("发送消息给 {0}…", [name]),
  get send() {
    return t("发送");
  },
  get voice() {
    return t("语音输入（暂未开放）");
  },
  get sending() {
    return t("发送中…");
  },
  get retry() {
    return t("重试发送");
  },
  get messageActions() {
    return t("消息操作");
  },
  get resend() {
    return t("重新发送");
  },
  get stop() {
    return t("停止生成");
  },
  get stopping() {
    return t("正在停止…");
  },
  get taskFailed() {
    return t("任务未完成");
  },
  get working() {
    return t("正在回复…");
  },
  get botWorking() {
    return t("正在工作");
  },
  get complete() {
    return t("回复已结束");
  },
  get history() {
    return t("聊天记录");
  },
  get userMessage() {
    return t("你的消息");
  },
  assistantMessage: (name: string) => t("{0} 的回复", [name]),
  get latest() {
    return t("返回最新");
  },
  get newMessage() {
    return t("有新消息");
  },
  get earlier() {
    return t("查看更早的消息");
  },
  get image() {
    return t("消息图片");
  },
  get gallery() {
    return t("图片图库");
  },
  get viewImage() {
    return t("查看图片");
  },
  get previousImage() {
    return t("上一张图片");
  },
  get nextImage() {
    return t("下一张图片");
  },
  get imageUnavailable() {
    return t("图片暂时无法加载，可下载原图。");
  },
  get imageSource() {
    return t("网页来源");
  },
  get upload() {
    return t("添加文件");
  },
  get download() {
    return t("下载");
  },
  get removeFile() {
    return t("移除文件");
  },
  errors: {
    get connect() {
      return t("连接失败。请刷新页面重试。");
    },
    get unconfirmed() {
      return t("发送未确认。重试会核对原请求。");
    },
    get stop() {
      return t("停止失败。请重试。");
    },
    get draft() {
      return t("草稿保存失败。请允许浏览器存储后重试。");
    },
    get reply() {
      return t("回复失败。请检查模型配置、余额或网络。");
    },
    get busy() {
      return t("会话正在回复。请等待完成后再发送。");
    },
    get model() {
      return t("模型尚未配置。请检查服务商凭据或选择其他模型。");
    },
    get input() {
      return t("消息格式有误。请修改后发送。");
    },
    get download() {
      return t("文件下载失败。请重试。");
    },
    get file() {
      return t("附件已不可用。请移除后重新上传。");
    },
  },
} as const;
