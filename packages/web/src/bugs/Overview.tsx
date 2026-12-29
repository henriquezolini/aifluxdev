import {
  BUG_NUMBERS,
  type BugNumber,
  type BugSummary,
  CRITICALITIES,
  type Criticality,
} from "@flux/core";
import { TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { cx } from "../lib/class-names.ts";
import type { BugParams } from "./filters.ts";

const COLORS: Record<Criticality, string> = {
  critica: "bg-criticality-critica-bar",
  alta: "bg-criticality-alta-bar",
  media: "bg-criticality-media-bar",
  baixa: "bg-criticality-baixa-bar",
};
const ALERTS = ["segurancaSemCorrecao", "semReproducao"] as const satisfies readonly BugNumber[];

function NumberLink({
  name,
  count,
  params,
  mark,
  className,
}: {
  name: BugNumber;
  count: number;
  params: BugParams;
  mark: ReactNode;
  className?: string;
}) {
  const isCurrent = params.isNumber(name);
  const [one, many] = BUG_NUMBERS[name].label;
  return (
    <Link
      to={params.numberLink(name)}
      data-number={name}
      aria-current={isCurrent || undefined}
      title={isCurrent ? "Limpar este filtro" : "Filtrar"}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 whitespace-nowrap",
        isCurrent ? "bg-accent-soft font-medium text-accent" : "hover:bg-surface-sunken",
        className,
      )}
    >
      {mark}
      <span>
        <span className="font-semibold tabular-nums">{count}</span> {count === 1 ? one : many}
      </span>
      {isCurrent && <X aria-hidden className="size-3.5" />}
    </Link>
  );
}

export function Overview({
  summary: { numbers },
  params,
}: {
  summary: BugSummary;
  params: BugParams;
}) {
  const levels = CRITICALITIES.filter((name) => numbers[name] > 0);
  const alerts = ALERTS.filter((name) => numbers[name] > 0);
  const chosen = levels.find((name) => params.isNumber(name));
  return (
    <nav
      aria-label="Resumo dos bugs"
      className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5"
    >
      <p className="whitespace-nowrap">
        <span className="text-xl font-semibold tabular-nums">{numbers.abertos}</span>{" "}
        {BUG_NUMBERS.abertos.label[numbers.abertos === 1 ? 0 : 1]}
      </p>
      {levels.length > 0 && (
        <div className="min-w-80 flex-1">
          <div aria-hidden className="flex h-2 gap-0.5 px-2">
            {levels.map((name) => (
              <Link
                key={name}
                to={params.numberLink(name)}
                tabIndex={-1}
                title={`${numbers[name]} ${BUG_NUMBERS[name].label[numbers[name] === 1 ? 0 : 1]}`}
                style={{ flexGrow: numbers[name] }}
                className={cx(
                  "min-w-1.5 first:rounded-l-full last:rounded-r-full",
                  COLORS[name],
                  chosen && chosen !== name && "opacity-25",
                )}
              />
            ))}
          </div>
          <ul className="mt-1 flex flex-wrap gap-x-2 text-xs">
            {levels.map((name) => (
              <li key={name}>
                <NumberLink
                  name={name}
                  count={numbers[name]}
                  params={params}
                  mark={<span aria-hidden className={cx("size-2 rounded-full", COLORS[name])} />}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      {alerts.length > 0 && (
        <ul className="-mx-2">
          {alerts.map((name) => (
            <li key={name}>
              <NumberLink
                name={name}
                count={numbers[name]}
                params={params}
                mark={<TriangleAlert aria-hidden className="size-4 shrink-0 text-warning" />}
              />
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
