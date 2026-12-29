import { type ReactNode, useState } from "react";
import { cx } from "../lib/class-names.ts";

const SIDES = {
  top: "bottom-full left-1/2 mb-1.5 -translate-x-1/2",
  right: "top-1/2 left-full ml-2 -translate-y-1/2",
} as const;

export function Tooltip({
  text,
  side = "top",
  children,
}: {
  text: string;
  side?: keyof typeof SIDES;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: o alvo do foco é o filho
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={({ key }) => key === "Escape" && setOpen(false)}
    >
      {children}
      {isOpen && (
        <span
          role="tooltip"
          className={cx(
            "pointer-events-none absolute z-40 w-max max-w-64 rounded-md bg-text px-2 py-1 text-xs text-text-inverse",
            SIDES[side],
          )}
        >
          {text}
        </span>
      )}
    </span>
  );
}
