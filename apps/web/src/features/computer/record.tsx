import type { ComputerView } from "@domos/agent/computer/catalog";
import { Dialog } from "@domos/ui/dialog";
import { Disclosure } from "@domos/ui/disclosure";
import { ActionMenu } from "@domos/ui/menu";
import { PanelRow } from "@domos/ui/panel";
import { SettingRow } from "@domos/ui/setting-row";
import { t, useLocale } from "@domos/ui/use-locale";
import { DesktopIcon } from "@phosphor-icons/react/dist/csr/Desktop";
import { useState } from "react";
import { client } from "../../client.ts";
import { computerLabels } from "./copy.ts";
import { ConfirmComputerAction } from "./dialogs.tsx";

type RecordProps = {
  item: ComputerView;
  admin: boolean;
  busy: boolean;
  error: string;
  bots: string[];
  run: (action: () => Promise<unknown>) => Promise<boolean>;
};

export function ComputerRecord(props: RecordProps) {
  useLocale();
  const { item, admin, bots } = props;
  const [open, setOpen] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  return (
    <>
      <div className="computer-record">
        <PanelRow
          icon={<DesktopIcon />}
          title={item.name}
          value={t("{0} · {1} 个机器人", [
            item.error
              ? t("连接异常")
              : item.authorized
                ? computerLabels.state[item.state]
                : t("待授权"),
            bots.length,
          ])}
          onClick={() => setOpen(true)}
        />
        <ActionMenu
          label={t("{0}的更多操作", [item.name])}
          items={[
            { label: t("查看详情"), onSelect: () => setOpen(true) },
            ...(item.kind === "process"
              ? []
              : [
                  {
                    label: t("高级设置"),
                    onSelect: () => {
                      setAdvanced(true);
                      setOpen(true);
                    },
                  },
                ]),
          ]}
        />
      </div>
      <Dialog open={open} onOpenChange={setOpen} title={item.name}>
        <div className="settings-group">
          <SettingRow title={t("位置")}>
            {computerLabels.boundary[item.boundary]}
          </SettingRow>
          <SettingRow title={t("状态")}>
            {computerLabels.state[item.state]}
          </SettingRow>
          <SettingRow title={t("使用此电脑的机器人")}>
            {bots.join("、") || t("暂无")}
          </SettingRow>
          <SettingRow title={t("文件位置")}>{item.directory}</SettingRow>
          {item.error && (
            <p className="alert" role="alert">
              {item.error}
            </p>
          )}
          {admin && <ComputerAccess {...props} />}
          {item.kind === "process" ? (
            <SettingRow title={t("网络")}>
              {computerLabels.network[item.network]}
            </SettingRow>
          ) : (
            <Disclosure
              open={advanced}
              onToggle={(event) => setAdvanced(event.currentTarget.open)}
              label={t("高级设置")}
            >
              <SettingRow title={t("网络")}>
                {computerLabels.network[item.network]}
              </SettingRow>
              {admin && item.authorized && <ContainerSettings {...props} />}
            </Disclosure>
          )}
        </div>
      </Dialog>
    </>
  );
}

export function ComputerAccess({ item, bots, busy, error, run }: RecordProps) {
  useLocale();
  return (
    <SettingRow
      title={t("工具访问")}
      description={
        item.kind === "process"
          ? t("允许机器人使用这台电脑的文件和命令。权限与 Domos 相同。")
          : t("允许使用此环境的机器人访问命令与文件。")
      }
    >
      {item.authorized ? (
        <ConfirmComputerAction
          title={t("撤销授权")}
          label={t("撤销授权")}
          description={t("此电脑上的命令与文件工具将停用。使用者：{0}。", [
            bots.join("、") || t("暂无"),
          ])}
          busy={busy}
          error={error}
          onConfirm={() =>
            run(() =>
              client.computer.authorize({ id: item.id, authorized: false }),
            )
          }
        />
      ) : (
        <ConfirmComputerAction
          title={t("授权使用{0}", [item.name])}
          description={t(
            "命令和文件工具使用服务进程的系统权限。工作目录不提供安全隔离。仅在信任 Bot 的任务时授权。",
          )}
          label={t("确认授权")}
          variant="primary"
          busy={busy}
          error={error}
          onConfirm={() =>
            run(() =>
              client.computer.authorize({ id: item.id, authorized: true }),
            )
          }
        />
      )}
    </SettingRow>
  );
}

function ContainerSettings({ item, bots, busy, error, run }: RecordProps) {
  useLocale();
  const running = item.state === "running";
  return (
    <>
      <SettingRow
        title={t("容器运行")}
        description={t(
          "停止容器内的进程。下次使用工具时，自动准备的电脑会重新启动。",
        )}
      >
        <ConfirmComputerAction
          title={running ? t("停止电脑") : t("启动电脑")}
          label={running ? t("确认停止") : t("确认启动")}
          description={t("使用者：{0}。{1}", [
            bots.join("、") || t("暂无"),
            running ? t("容器内的进程将结束。") : t("将启动此工作电脑。"),
          ])}
          busy={busy}
          error={error}
          onConfirm={() =>
            run(() =>
              client.computer.manage({
                id: item.id,
                action: running ? "stop" : "start",
              }),
            )
          }
        />
      </SettingRow>
      <SettingRow
        title={t("重建容器")}
        description={t(
          "使用当前发布环境重建。保留工作卷和账号，结束容器内的进程。",
        )}
      >
        <ConfirmComputerAction
          title={t("重建工作容器")}
          label={t("确认重建")}
          description={t(
            "将采用当前发布环境（如有）。工作卷和账号保留，临时层文件丢弃。使用者：{0}。",
            [bots.join("、") || t("暂无")],
          )}
          busy={busy}
          error={error}
          onConfirm={() =>
            run(() =>
              client.computer.manage({ id: item.id, action: "rebuild" }),
            )
          }
        />
      </SettingRow>
    </>
  );
}
