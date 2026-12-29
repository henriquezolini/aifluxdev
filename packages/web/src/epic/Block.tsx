import { ChevronDown } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cx } from "../lib/class-names.ts";
import { CARD } from "../shell/Page.tsx";

export function Block({
  id,
  title,
  summary,
  startsOpen = true,
  action,
  children,
}: {
  id?: string;
  title: string;
  summary?: ReactNode;
  startsOpen?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(startsOpen);
  return (
    <section id={id} aria-label={title} className={cx(CARD, "scroll-mt-64")}>
      <div className="flex min-h-14 items-center gap-4 pr-4">
        <h2 className="min-w-0 grow">
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => setOpen(!isOpen)}
            className="flex w-full items-center gap-2 rounded-lg py-4 pl-4 text-left -outline-offset-2"
          >
            <ChevronDown
              aria-hidden
              className={cx(
                "size-5 shrink-0 text-text-muted motion-safe:transition-transform",
                !isOpen && "-rotate-90",
              )}
            />
            <span className="text-base font-semibold">{title}</span>
            {summary && <span className="truncate text-text-muted">{summary}</span>}
          </button>
        </h2>
        {isOpen && action}
      </div>
      {isOpen && <div className="border-t border-border">{children}</div>}
    </section>
  );
}
