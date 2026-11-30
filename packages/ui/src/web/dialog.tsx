import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { t, useLocale } from "@domos/ui/use-locale";
import {
  createContext,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useContext,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "./controls.tsx";
import { ScrollArea } from "./scroll-area.tsx";

export { BaseDialog as PanelDialog };

const FooterContext = createContext<HTMLElement | null | undefined>(undefined);

export function DialogFooter({ children }: { children: ReactNode }) {
  useLocale();
  const target = useContext(FooterContext);
  return target === undefined
    ? children
    : target && createPortal(children, target);
}

export function Dialog({
  open,
  onOpenChange,
  onOpenChangeComplete,
  trigger,
  title,
  description,
  children,
  className,
  finalFocus,
  initialFocus,
  footer,
  viewportRef,
  headerActions,
  subheader,
  onBack,
  backDisabled,
  layout = "window",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenChangeComplete?: (open: boolean) => void;
  trigger?: ReactElement;
  title: ReactNode;
  description?: string;
  children: ReactNode;
  className?: string;
  finalFocus?: () => HTMLElement | null;
  initialFocus?: () => HTMLElement | null;
  footer?: ReactNode;
  viewportRef?: RefObject<HTMLDivElement | null>;
  headerActions?: ReactNode;
  subheader?: ReactNode;
  onBack?: () => void;
  backDisabled?: boolean;
  layout?: "window" | "task";
}) {
  useLocale();
  const internalBody = useRef<HTMLDivElement>(null);
  const body = viewportRef ?? internalBody;
  const [footerTarget, setFooterTarget] = useState<HTMLElement | null>(null);
  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
    >
      {trigger && <BaseDialog.Trigger render={trigger} />}
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="dialog-backdrop" forceRender />
        <BaseDialog.Popup
          className={`dialog-popup ${className ?? ""}`}
          data-layout={layout}
          finalFocus={finalFocus}
          initialFocus={
            initialFocus ??
            (() =>
              Array.from(
                body.current?.querySelectorAll<HTMLElement>(
                  "button, input, textarea, a[href], [role=combobox]",
                ) ?? [],
              ).find(
                (element) =>
                  element.checkVisibility() && !element.matches(":disabled"),
              ) ??
              body.current
                ?.closest(".dialog-popup")
                ?.querySelector<HTMLElement>(".dialog-footer button") ??
              body.current)
          }
        >
          <header className="dialog-header">
            {onBack && (
              <Button
                variant="ghost"
                size="icon-small"
                aria-label={t("返回")}
                disabled={backDisabled}
                onClick={onBack}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="m12 4-6 6 6 6" />
                </svg>
              </Button>
            )}
            <BaseDialog.Title className="dialog-title">
              {title}
            </BaseDialog.Title>
            {headerActions && (
              <div className="dialog-header-actions">{headerActions}</div>
            )}
            <BaseDialog.Close
              aria-label={t("关闭弹窗")}
              render={<Button variant="ghost" size="icon-small" />}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m4 4 8 8m0-8-8 8" />
              </svg>
            </BaseDialog.Close>
          </header>
          {description && (
            <BaseDialog.Description className="dialog-description">
              {description}
            </BaseDialog.Description>
          )}
          {subheader && <div className="dialog-subheader">{subheader}</div>}
          <FooterContext value={footerTarget}>
            <ScrollArea className="dialog-body" viewportRef={body}>
              {children}
            </ScrollArea>
            <footer className="dialog-footer" ref={setFooterTarget}>
              {footer}
            </footer>
          </FooterContext>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = t("删除"),
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
}) {
  useLocale();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <div className="dialog-actions">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t("取消")}
          </Button>
          <Button
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {null}
    </Dialog>
  );
}
