import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible";
import type { ComponentProps, ReactNode } from "react";
import { Caret } from "./caret.tsx";

export { BaseCollapsible as CollapsibleParts };

export function Collapsible({
  label,
  children,
  className = "",
  open,
  onOpenChange,
}: {
  label: ReactNode;
  children: ReactNode;
  className?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <BaseCollapsible.Root
      className={`disclosure collapsible ${className}`}
      open={open}
      onOpenChange={onOpenChange}
    >
      <BaseCollapsible.Trigger className="disclosure-heading">
        <span className="disclosure-label">{label}</span>
        <Caret />
      </BaseCollapsible.Trigger>
      <BaseCollapsible.Panel className="disclosure-panel">
        {children}
      </BaseCollapsible.Panel>
    </BaseCollapsible.Root>
  );
}

export function Disclosure({
  label,
  children,
  className = "",
  onToggle,
  ...props
}: ComponentProps<"details"> & { label: ReactNode }) {
  return (
    <details
      {...props}
      className={`disclosure ${className}`}
      onToggle={(event) => {
        if (event.target === event.currentTarget) onToggle?.(event);
      }}
    >
      <summary className="disclosure-heading">
        <span className="disclosure-label">{label}</span>
        <Caret />
      </summary>
      {children}
    </details>
  );
}
