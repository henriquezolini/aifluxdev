import type { ReactNode } from "react";
import { cx } from "../lib/class-names.ts";

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="flex flex-col items-center rounded-lg border border-dashed border-border-strong bg-surface-raised px-6 py-12 text-center">
      <h2 className="text-base font-semibold">{title}</h2>
      {children && <div className="mt-1 max-w-prose space-y-3 text-text-muted">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </section>
  );
}

export function Skeleton({ label = "Carregando", lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, line) => line).map((line) => (
        <div
          key={line}
          className={cx(
            "h-4 rounded bg-border motion-safe:animate-pulse",
            line === lines - 1 ? "w-2/5" : "w-4/5",
          )}
        />
      ))}
    </div>
  );
}
