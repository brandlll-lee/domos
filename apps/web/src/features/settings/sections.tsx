import { t } from "@domos/ui/use-locale";
import { DesktopIcon } from "@phosphor-icons/react/dist/csr/Desktop";
import { GearIcon } from "@phosphor-icons/react/dist/csr/Gear";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import type { ReactNode } from "react";
import { ComputerSettings } from "../computer/settings.tsx";
import { AISettings } from "./ai.tsx";
import { GeneralSettings } from "./general.tsx";

export type SettingsAccess = {
  admin: boolean;
  deviceId?: string;
  standalone: boolean;
};
type SectionProps = SettingsAccess & {
  botId?: number;
  page?: string;
  onPageChange: (page?: string) => void;
};

export type SettingsSection = "general" | "ai" | "computers";

export const sections: Record<
  SettingsSection,
  {
    label: string;
    description: string;
    icon: typeof GearIcon;
    pages?: Record<string, { label: string; parent?: string }>;
    render: (props: SectionProps) => ReactNode;
  }
> = {
  general: {
    get label() {
      return t("通用");
    },
    get description() {
      return t("主题与数据管理。");
    },
    icon: GearIcon,
    render: (props: SectionProps) => <GeneralSettings {...props} />,
  },
  ai: {
    get label() {
      return t("AI 服务");
    },
    get description() {
      return t("管理服务连接和可用模型。");
    },
    icon: SparkleIcon,
    render: ({ admin, botId }: SectionProps) => (
      <AISettings botId={botId} admin={admin} />
    ),
  },
  computers: {
    get label() {
      return t("当前电脑");
    },
    description: "",
    icon: DesktopIcon,
    pages: {
      devices: {
        get label() {
          return t("设备访问");
        },
      },
      environments: {
        get label() {
          return t("工作环境");
        },
      },
      connection: {
        get label() {
          return t("连接新设备");
        },
        parent: "devices",
      },
      device: {
        get label() {
          return t("登录详情");
        },
        parent: "devices",
      },
      revocation: {
        get label() {
          return t("撤销其他登录");
        },
        parent: "devices",
      },
    },
    render: (props: SectionProps) => <ComputerSettings {...props} />,
  },
};

export const defaultSection: SettingsSection = "general";
