import type { Bot } from "@domos/agent/bots";
import { BOT_NAME_LENGTH, WORK_TEXT_LENGTH } from "@domos/agent/work/limits";
import { BotAvatar } from "@domos/ui/avatar";
import { Button } from "@domos/ui/controls";
import { TextField } from "@domos/ui/field";
import { InlineNotice } from "@domos/ui/message";
import { PanelHeader } from "@domos/ui/panel";
import { ScrollArea } from "@domos/ui/scroll-area";
import { t, useLocale } from "@domos/ui/use-locale";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { client } from "../../../client.ts";
import {
  AvatarEditor,
  IdentityPreview,
  useCharacterMedia,
} from "../avatar-editor.tsx";
import { useCustomColors } from "../color-preferences.ts";
import { AvatarEquipment } from "./avatar-equipment.tsx";
import {
  equipmentFields,
  type IdentityField,
  identityFields,
} from "./identity-state.ts";
import {
  type Profile,
  saveBotIdentity,
  useIdentityDraft,
  type WorkAction,
} from "./use-bot-work.ts";

const fields = [...identityFields, ...equipmentFields];
const fieldLabels: Record<IdentityField, string> = {
  get name() {
    return t("名字");
  },
  get instructions() {
    return t("长期指令");
  },
  get appearance() {
    return t("头像");
  },
  get headset() {
    return t("耳机位置");
  },
  get computer() {
    return t("电脑位置");
  },
};

export type IdentityEditorView = {
  page: "profile" | "appearance" | "equipment";
  scrollTop: number;
};

export function IdentityEditor({
  profile,
  action,
  onClose,
  onBack,
  view,
}: {
  profile: Profile;
  action: WorkAction;
  onClose: () => void;
  onBack: () => void;
  view: RefObject<IdentityEditorView>;
}) {
  useLocale();
  const draft = useIdentityDraft(profile);
  const { values, conflicts } = draft;
  const {
    name,
    instructions,
    appearance: { avatar, avatarAssetId },
  } = values;
  const { source, data } = useCharacterMedia(
    profile.id,
    avatarAssetId,
    avatarAssetId === profile.avatarAssetId ? profile.avatarMedia : undefined,
  );
  const [page, setPage] = useState(view.current.page);
  const viewport = useRef<HTMLDivElement>(null);
  const navigate = (next: IdentityEditorView["page"]) => {
    view.current.page = next;
    setPage(next);
  };
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const save = () => {
      view.current.scrollTop = node.scrollTop;
    };
    const observer = new ResizeObserver(() => {
      if (!node.clientWidth || !node.clientHeight) return;
      node.scrollTop = view.current.scrollTop;
      node.addEventListener("scroll", save);
      observer.disconnect();
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", save);
    };
  }, [view]);
  const [colors, setColors] = useCustomColors();
  const dirty = draft.dirty.length > 0;
  const input = {
    botId: profile.id,
    name,
    instructions,
    avatar,
    avatarAssetId,
    revision: profile.revision,
    headset: source ? values.headset : undefined,
    computer: source ? values.computer : undefined,
  };
  return (
    <section className="profile-editor" aria-label={t("编辑资料")}>
      <PanelHeader
        title={
          page === "profile"
            ? t("编辑资料")
            : page === "appearance"
              ? t("外观")
              : t("装备位置")
        }
        onClose={() => {
          if (viewport.current)
            view.current.scrollTop = viewport.current.scrollTop;
          onClose();
        }}
        onBack={() =>
          page === "profile"
            ? onBack()
            : navigate(page === "equipment" ? "appearance" : "profile")
        }
      />
      <ScrollArea
        className="profile-scroll"
        viewportClassName="profile-viewport"
        viewportRef={viewport}
      >
        <form
          id={`profile-${profile.id}`}
          className="profile-body"
          aria-busy={action.busy}
          onSubmit={(event) => {
            event.preventDefault();
            if (!dirty || conflicts.length || !name.trim() || action.busy)
              return;
            void action.run(["profile", input], (requestId) =>
              saveBotIdentity(profile.id, fields, () =>
                client.work.update({ ...input, requestId }),
              ),
            );
          }}
        >
          <fieldset className="bot-fields" disabled={action.busy}>
            {page === "profile" ? (
              <>
                <IdentityPreview
                  name={name}
                  avatar={avatar}
                  media={source}
                  onEdit={() => navigate("appearance")}
                />
                <div className="profile-info-fields">
                  <TextField
                    label={t("名字")}
                    value={name}
                    onValueChange={(value) => draft.change("name", value)}
                    required
                    maxLength={BOT_NAME_LENGTH}
                  />
                  <TextField
                    label={t("长期指令")}
                    description={t("告诉伙伴，你希望它怎样帮助你。")}
                    value={instructions}
                    onValueChange={(value) =>
                      draft.change("instructions", value)
                    }
                    multiline
                    maxLength={WORK_TEXT_LENGTH}
                  />
                </div>
              </>
            ) : page === "appearance" ? (
              <AvatarEditor
                value={avatar}
                assetId={avatarAssetId}
                source={source}
                characters={data}
                onAssetChange={(id) =>
                  draft.changeAppearance({ avatarAssetId: id })
                }
                onChange={(avatar) => draft.changeAppearance({ avatar })}
                onEquipment={() => navigate("equipment")}
                colors={colors}
                onColorsChange={setColors}
              />
            ) : (
              source && (
                <AvatarEquipment
                  avatar={avatar}
                  source={source}
                  headset={values.headset ?? source.headset}
                  computer={values.computer ?? source.computer}
                  onChange={(field, value) =>
                    draft.change(field, value, source[field])
                  }
                />
              )
            )}
            {conflicts.map((field) => (
              <InlineNotice key={field}>
                <span>
                  {fieldLabels[field]}
                  {t("已在别处更新。请选择要保留的内容。")}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    draft.resolve(field, "current");
                    action.clear();
                  }}
                >
                  {t("使用最新值")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={
                    equipmentFields.includes(field) && avatarAssetId === null
                  }
                  onClick={() => {
                    draft.resolve(field, "draft");
                    action.clear();
                  }}
                >
                  {t("保留我的修改")}
                </Button>
              </InlineNotice>
            ))}
            {profile.avatarMigrationError && (
              <InlineNotice>
                <span>{profile.avatarMigrationError}</span>
                <Button
                  type="button"
                  variant="ghost"
                  pending={action.busy}
                  onClick={() =>
                    void action.run({ migration: profile.id }, () =>
                      saveBotIdentity(profile.id, [], () =>
                        client.bots.retryCharacterMigration({
                          botId: profile.id,
                        }),
                      ),
                    )
                  }
                >
                  {t("重试收录角色")}
                </Button>
              </InlineNotice>
            )}
          </fieldset>
        </form>
      </ScrollArea>
      <footer className="profile-footer">
        <span
          className="profile-save-state"
          role={action.busy ? "status" : undefined}
        >
          {action.busy ? t("正在保存…") : dirty ? t("有未保存的修改") : ""}
        </span>
        <Button
          type="button"
          variant="ghost"
          disabled={!dirty || action.busy}
          onClick={() => {
            draft.reset(fields);
            action.clear();
          }}
        >
          {t("还原")}
        </Button>
        <Button
          type="submit"
          form={`profile-${profile.id}`}
          aria-label={t("保存身份")}
          pending={action.busy}
          disabled={!dirty || !name.trim() || conflicts.length > 0}
        >
          {t("保存")}
        </Button>
      </footer>
    </section>
  );
}
export function BotIdentity({
  bot,
  profile,
  onEdit,
  pending,
}: {
  bot: Bot;
  profile: Profile | null;
  onEdit: () => void;
  pending: boolean;
}) {
  useLocale();
  return (
    <section className="bot-hero" aria-label={t("Bot资料")}>
      <Button
        variant="ghost"
        size="icon"
        className="bot-hero-avatar"
        aria-label={t("编辑")}
        onClick={onEdit}
        pending={pending}
      >
        <BotAvatar
          botId={bot.id}
          interactive
          seed={bot.avatar}
          size="panel"
          statusLabel={t("正在工作")}
        />
        <span className="bot-hero-pencil" aria-hidden="true">
          <PencilSimpleIcon size={12} />
        </span>
      </Button>
      <div className="bot-hero-copy">
        <h2>{bot.name}</h2>
        {profile?.instructions.trim() && <p>{profile.instructions}</p>}
      </div>
    </section>
  );
}
