import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";
import { cx } from "../lib/class-names.ts";

export type Tab = { id: string; label: string; content: ReactNode; disabled?: boolean };

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

export function Tabs({
  label,
  tabs,
  current,
  onChange,
}: {
  label: string;
  tabs: readonly Tab[];
  current: string;
  onChange: (id: string) => void;
}) {
  const base = useId();
  const list = useRef<HTMLDivElement>(null);
  const enabled = tabs.filter(({ disabled }) => !disabled);

  const move = (event: KeyboardEvent) => {
    const index = enabled.findIndex(({ id }) => id === current);
    const step = STEPS[event.key];
    const target =
      step === undefined
        ? event.key === "Home"
          ? enabled[0]
          : event.key === "End"
            ? enabled.at(-1)
            : undefined
        : enabled[(index + step + enabled.length) % enabled.length];
    if (!target) return;
    event.preventDefault();
    onChange(target.id);
    list.current?.querySelector<HTMLElement>(`[data-tab="${target.id}"]`)?.focus();
  };

  return (
    <div>
      <div
        ref={list}
        role="tablist"
        aria-label={label}
        className="flex gap-6 overflow-x-auto border-b border-border print:hidden"
      >
        {tabs.map(({ id, label: name, disabled }) => (
          <button
            key={id}
            type="button"
            role="tab"
            data-tab={id}
            id={`${base}-${id}`}
            aria-controls={`${base}-painel`}
            aria-selected={id === current}
            tabIndex={id === current ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(id)}
            onKeyDown={move}
            className={cx(
              "border-b-2 px-1 py-3 font-medium whitespace-nowrap -outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
              id === current
                ? "border-accent text-accent"
                : "border-transparent text-text-muted hover:border-border-strong hover:text-text",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${base}-painel`} aria-labelledby={`${base}-${current}`}>
        {tabs.find(({ id }) => id === current)?.content}
      </div>
    </div>
  );
}
