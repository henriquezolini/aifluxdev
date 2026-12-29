import { BUG_NUMBERS, type BugNumber, type BugQuery } from "@flux/core";
import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { bugsView } from "../lib/preferences.ts";

export const BUG_FILTERS = [
  "q",
  "situacao",
  "criticidade",
  "categoria",
  "comprovacao",
  "repo",
  "fila",
  "espera",
  "lote",
  "achadoEm",
] as const;
export type BugFilterName = (typeof BUG_FILTERS)[number];
type Filter = Partial<Record<BugFilterName, string>>;

export const BUG_VIEWS = ["quadro", "lista", "publicar"] as const;
export type BugView = (typeof BUG_VIEWS)[number];

const viewIn = (name: string | null): BugView | undefined =>
  BUG_VIEWS.find((view) => view === name);
export const rememberView = (view: BugView): void => {
  if (view !== "publicar") bugsView.write(view);
};

const withCurrentNames = (situations: string): string =>
  situations.replaceAll("aguardando_voce", "conferido");

const isSame = (filter: Filter, wanted: Filter): boolean =>
  BUG_FILTERS.every((name) => (filter[name] ?? "") === (wanted[name] ?? ""));

export function useBugParams() {
  const [params, setParams] = useSearchParams();
  const written = params.toString();
  const { filter, asked, order } = useMemo(() => {
    const current = new URLSearchParams(written);
    const filter: Filter = {};
    for (const name of BUG_FILTERS) {
      const value = current.get(name);
      if (value) filter[name] = name === "situacao" ? withCurrentNames(value) : value;
    }
    return {
      filter,
      asked: viewIn(current.get("visao")),
      order: current.get("ordem"),
    };
  }, [written]);
  const view = asked ?? viewIn(bugsView.read()) ?? "quadro";
  const query = useMemo(
    () => ({ ...filter, ...(order ? { ordem: order } : {}) }) as BugQuery,
    [filter, order],
  );

  const change = (patch: Record<string, string | null>) =>
    setParams(
      (current) => {
        for (const [name, value] of Object.entries(patch)) {
          if (value) current.set(name, value);
          else current.delete(name);
        }
        return current;
      },
      { replace: true, preventScrollReset: true },
    );
  const clear = () => change(Object.fromEntries(BUG_FILTERS.map((name) => [name, null])));

  const isNumber = (name: BugNumber): boolean =>
    name === "prontos" && view === "publicar"
      ? true
      : view !== "publicar" && isSame(filter, BUG_NUMBERS[name].filter);
  const numberLink = (name: BugNumber): string => {
    const next = new URLSearchParams(isNumber(name) ? {} : BUG_NUMBERS[name].filter);
    if (asked && asked !== "publicar") next.set("visao", asked);
    return `?${next}`;
  };
  const viewLink = (wanted: BugView): string => {
    const next = new URLSearchParams(wanted === "publicar" ? {} : filter);
    next.set("visao", wanted);
    return `?${next}`;
  };
  return {
    filter,
    query,
    view,
    order,
    openKey: params.get("bug"),
    isFiltering: Object.keys(filter).length > 0,
    change,
    clear,
    isNumber,
    numberLink,
    viewLink,
  };
}

export type BugParams = ReturnType<typeof useBugParams>;
