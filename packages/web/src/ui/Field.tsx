import { ChevronDown, CircleAlert } from "lucide-react";
import { type ComponentProps, createContext, type ReactNode, useContext, useId } from "react";
import { cx } from "../lib/class-names.ts";

type FieldState = { id: string; describedBy: string | undefined; invalid: boolean };

const FieldContext = createContext<FieldState | null>(null);

export function Field({
  label,
  hint,
  error,
  aside,
  optional = false,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | false | null | undefined;
  aside?: ReactNode;
  optional?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-ajuda`, error && `${id}-erro`].filter(Boolean).join(" ");
  return (
    <FieldContext value={{ id, describedBy: described || undefined, invalid: Boolean(error) }}>
      <div>
        <label htmlFor={id} className="block font-semibold">
          {label}
          {optional && <span className="font-normal text-text-muted"> (opcional)</span>}
        </label>
        {hint && (
          <p id={`${id}-ajuda`} className="mt-0.5 max-w-prose text-text-muted">
            {hint}
          </p>
        )}
        <div className="mt-2 min-w-0">
          {children}
          {error && (
            <p id={`${id}-erro`} role="alert" className="mt-2 flex items-start gap-1.5 text-danger">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </p>
          )}
          {aside && <div className="mt-2 text-text-muted">{aside}</div>}
        </div>
      </div>
    </FieldContext>
  );
}

const CONTROL =
  "w-full rounded-md border border-border-strong bg-surface-raised px-3 py-1.5 text-sm shadow-xs placeholder:text-text-muted focus-visible:-outline-offset-1 aria-invalid:border-danger disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-text-muted";

function useControl() {
  const field = useContext(FieldContext);
  if (!field) return {};
  return {
    id: field.id,
    "aria-describedby": field.describedBy,
    "aria-invalid": field.invalid || undefined,
  };
}

type Mono = { mono?: boolean };

export function Input({ mono = false, className, ...rest }: ComponentProps<"input"> & Mono) {
  return (
    <input
      {...useControl()}
      className={cx(CONTROL, "h-9", mono && "font-mono", className)}
      {...rest}
    />
  );
}

export function Textarea({
  mono = false,
  height = "min-h-20 max-h-96",
  className,
  ...rest
}: ComponentProps<"textarea"> & Mono & { height?: string }) {
  return (
    <textarea
      {...useControl()}
      className={cx(CONTROL, "field-sizing-content", height, mono && "font-mono", className)}
      {...rest}
    />
  );
}

export function Select({ className, ...rest }: ComponentProps<"select">) {
  return (
    <div className={cx("relative w-full", className)}>
      <select {...useControl()} className={cx(CONTROL, "h-9 appearance-none pr-9")} {...rest} />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-2.5 right-3 size-4 text-text-muted"
      />
    </div>
  );
}

export function Switch({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-describedby={`${id}-ajuda`}
        onChange={({ target }) => onChange(target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-accent"
      />
      <div>
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <p id={`${id}-ajuda`} className="max-w-prose text-text-muted">
          {hint}
        </p>
      </div>
    </div>
  );
}
