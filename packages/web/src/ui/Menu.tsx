import { Ellipsis } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cx } from "../lib/class-names.ts";
import { IconButton } from "./Button.tsx";

export type MenuItem = { label: string; onSelect: () => void; blocked?: string | undefined };

export function Menu({ label, items }: { label: string; items: readonly MenuItem[] }) {
  const [isOpen, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = ({ target }: Event) => {
      if (target instanceof Node && !root.current?.contains(target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div ref={root} className="relative">
      <IconButton
        icon={Ellipsis}
        label={label}
        title={label}
        aria-expanded={isOpen}
        aria-controls={id}
        onClick={() => setOpen(!isOpen)}
      />
      {isOpen && (
        <ul
          id={id}
          className="absolute top-full right-0 z-30 mt-1 w-72 rounded-md border border-border bg-surface-raised py-1 shadow-lg"
        >
          {items.map(({ label: name, onSelect, blocked }) => (
            <li key={name}>
              <button
                type="button"
                disabled={blocked !== undefined}
                onClick={() => {
                  setOpen(false);
                  onSelect();
                }}
                className={cx(
                  "w-full px-4 py-2 text-left font-medium -outline-offset-2",
                  blocked === undefined ? "hover:bg-surface" : "cursor-not-allowed text-text-muted",
                )}
              >
                {name}
                {blocked && <span className="mt-0.5 block text-xs font-normal">{blocked}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
