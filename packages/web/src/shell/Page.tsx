import { ChevronDown, ChevronRight, Menu } from "lucide-react";
import { Fragment, type ReactNode, useContext, useEffect, useState } from "react";
import { Link } from "react-router";
import { type LiveStatus, useLiveState } from "../api/live.tsx";
import { cx } from "../lib/class-names.ts";
import { IconButton } from "../ui/Button.tsx";
import { MenuContext } from "./menu-context.ts";

export type Crumb = { label: string; to: string };

const LIVE_LABELS: Record<LiveStatus, string> = {
  conectando: "conectando",
  ao_vivo: "ao vivo",
  reconectando: "reconectando",
};

function LiveIndicator() {
  const { status } = useLiveState();
  return (
    <p role="status" className="flex items-center gap-1.5 text-xs text-text-muted">
      <span
        aria-hidden
        className={cx(
          "size-2 rounded-full",
          status === "ao_vivo" ? "bg-success" : "border border-text-muted",
        )}
      />
      {LIVE_LABELS[status]}
    </p>
  );
}

const CONTAINER = "mx-auto w-full max-w-screen-2xl px-4 sm:px-6 lg:px-8";

export function Page({
  title,
  crumbs = [],
  actions,
  live = false,
  pinned = true,
  details,
  below,
  children,
}: {
  title: string;
  crumbs?: readonly Crumb[];
  actions?: ReactNode;
  live?: boolean;
  pinned?: boolean;
  details?: ReactNode;
  below?: ReactNode;
  children: ReactNode;
}) {
  const openMenu = useContext(MenuContext);
  useEffect(() => {
    document.title = title === "aifluxdev" ? title : `${title} | aifluxdev`;
  }, [title]);

  return (
    <>
      <header
        className={cx(
          "border-b border-border bg-surface-raised",
          pinned ? "sticky top-0 z-20" : "print:hidden",
        )}
      >
        <div className={cx(CONTAINER, "flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 py-3")}>
          <IconButton icon={Menu} label="Abrir o menu" onClick={openMenu} className="lg:hidden" />
          <div className="min-w-0 grow">
            {crumbs.length > 0 && (
              <nav aria-label="Caminho" className="flex items-center gap-1 text-text-muted">
                {crumbs.map(({ label, to }, index) => (
                  <Fragment key={to}>
                    {index > 0 && <ChevronRight aria-hidden className="size-4 shrink-0" />}
                    <Link to={to} className="truncate hover:text-text">
                      {label}
                    </Link>
                  </Fragment>
                ))}
              </nav>
            )}
            <div className="flex flex-wrap items-baseline gap-x-4">
              <h1 className="truncate text-xl font-semibold tracking-tight">{title}</h1>
              {details}
            </div>
          </div>
          {live && <LiveIndicator />}
          {actions}
        </div>
        {below && <div className={CONTAINER}>{below}</div>}
      </header>
      <div className={cx(CONTAINER, below ? "pt-2 pb-8" : "py-8")}>{children}</div>
    </>
  );
}

export const CARD = "rounded-lg border border-border bg-surface-raised shadow-sm";

export function Sheet({
  title,
  intro,
  id,
  children,
}: {
  title: string;
  intro?: ReactNode;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-label={title} className={cx(CARD, "scroll-mt-24 p-6")}>
      <h2 className="text-base font-semibold">{title}</h2>
      {intro && <p className="mt-1 max-w-prose text-text-muted">{intro}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function FormSection({
  title,
  intro,
  children,
}: {
  title: string;
  intro: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="grid gap-x-8 gap-y-4 border-b border-border pb-8 last:border-b-0 last:pb-0 lg:grid-cols-[18rem_minmax(0,1fr)]"
    >
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-1 text-text-muted">{intro}</p>
      </div>
      <div className={cx(CARD, "min-w-0 p-6")}>{children}</div>
    </section>
  );
}

export function Disclosure({
  title,
  summary,
  forceOpen = false,
  children,
}: {
  title: string;
  summary: ReactNode;
  forceOpen?: boolean;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(forceOpen);
  if (forceOpen && !isOpen) setOpen(true);
  return (
    <details
      open={isOpen}
      onToggle={({ currentTarget }) => setOpen(currentTarget.open)}
      className="group"
    >
      <summary className="flex list-none items-center gap-4 rounded-lg px-6 py-4 -outline-offset-2 hover:bg-surface">
        <span className="min-w-0 grow">
          <span className="block font-semibold">{title}</span>
          <span className="block truncate text-text-muted">{summary}</span>
        </span>
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 text-text-muted group-open:rotate-180 motion-safe:transition-transform"
        />
      </summary>
      <div className="px-6 pt-2 pb-6">{children}</div>
    </details>
  );
}
