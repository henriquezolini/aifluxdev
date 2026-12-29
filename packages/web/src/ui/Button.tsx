import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Link } from "react-router";
import { cx } from "../lib/class-names.ts";
import { Tooltip } from "./Tooltip.tsx";

const VARIANTS = {
  primary: "border-transparent bg-accent text-text-inverse shadow-xs hover:bg-accent-strong",
  secondary: "border-border-strong bg-surface-raised text-text shadow-xs hover:bg-surface",
  danger: "border-border-strong bg-surface-raised text-danger shadow-xs hover:bg-danger-soft",
  quiet:
    "border-transparent bg-transparent text-text-muted hover:bg-surface-sunken hover:text-text",
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

const SHAPE =
  "inline-flex items-center justify-center rounded-md border font-semibold whitespace-nowrap";
const SIZES = {
  md: "min-h-9 gap-2 px-3 py-1.5 text-sm",
  sm: "min-h-7 gap-1.5 px-2 py-1 text-xs",
} as const;
const DISABLED = "disabled:cursor-not-allowed disabled:opacity-50";

type ButtonSize = keyof typeof SIZES;
type Look = { variant?: ButtonVariant; size?: ButtonSize; icon?: LucideIcon };

const lookOf = (variant: ButtonVariant, size: ButtonSize, className?: string) =>
  cx(SHAPE, SIZES[size], VARIANTS[variant], className);

export const BUTTON_LINK = lookOf("secondary", "md");

export function Button({
  variant = "secondary",
  size = "md",
  icon: Icon,
  loading = false,
  disabled = false,
  type = "button",
  className,
  children,
  onClick,
  ...rest
}: ComponentProps<"button"> & Look & { loading?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      className={cx(lookOf(variant, size, className), DISABLED)}
      onClick={(event) => {
        if (loading) event.preventDefault();
        else onClick?.(event);
      }}
      {...rest}
    >
      {loading ? (
        <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" />
      ) : (
        Icon && <Icon aria-hidden className="size-4" />
      )}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "secondary",
  size = "md",
  icon: Icon,
  className,
  children,
  ...rest
}: ComponentProps<typeof Link> & Look) {
  return (
    <Link className={lookOf(variant, size, className)} {...rest}>
      {Icon && <Icon aria-hidden className="size-4" />}
      {children}
    </Link>
  );
}

const ICON_SHAPE =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-surface-sunken hover:text-text";

export function IconLink({
  icon: Icon,
  label,
  ...rest
}: Omit<ComponentProps<typeof Link>, "children"> & { icon: LucideIcon; label: string }) {
  return (
    <Link aria-label={label} title={label} className={ICON_SHAPE} {...rest}>
      <Icon aria-hidden className="size-5" />
    </Link>
  );
}

export function IconButton({
  icon: Icon,
  label,
  className,
  tooltip = false,
  ...rest
}: Omit<ComponentProps<"button">, "children"> & {
  icon: LucideIcon;
  label: string;
  tooltip?: boolean;
}) {
  const button = (
    <button
      type="button"
      aria-label={label}
      className={cx(
        ICON_SHAPE,
        DISABLED,
        "aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
        className,
      )}
      {...rest}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
  return tooltip ? <Tooltip text={label}>{button}</Tooltip> : button;
}
