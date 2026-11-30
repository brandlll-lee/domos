import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { Tooltip } from "@base-ui/react/tooltip";
import type { ComponentProps } from "react";

export function Button({
  variant = "primary",
  size = "default",
  className = "",
  pending = false,
  disabled,
  children,
  hint,
  ...props
}: ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "ghost";
  size?: "default" | "small" | "icon" | "icon-small";
  pending?: boolean;
  hint?: string;
}) {
  const button = (
    <button
      className={`button ${className}`}
      data-variant={variant}
      data-size={size}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending && <span className="button-spinner" aria-hidden="true" />}
      {pending ? <span className="button-content">{children}</span> : children}
    </button>
  );
  return hint ? (
    <Tooltip.Root>
      <Tooltip.Trigger render={button} />
      <Tooltip.Portal>
        <Tooltip.Positioner
          className="tooltip-positioner"
          side="inline-end"
          sideOffset={8}
          collisionPadding={8}
        >
          <Tooltip.Popup className="tooltip-surface">{hint}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  ) : (
    button
  );
}

export function Switch({
  label,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <BaseSwitch.Root
      className="switch"
      nativeButton
      render={<button type="button" />}
      aria-label={label}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
    >
      <BaseSwitch.Thumb className="switch-thumb" />
    </BaseSwitch.Root>
  );
}
