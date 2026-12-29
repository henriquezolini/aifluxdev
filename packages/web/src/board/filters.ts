import {
  type BoardFilter,
  CRITICALITIES,
  type Criticality,
  TASK_TYPES,
  type Task,
} from "@flux/core";
import { useSearchParams } from "react-router";

export const FILTER_PARAMS = {
  type: "tipo",
  repo: "repo",
  criticality: "criticidade",
  onlyYours: "meu",
} as const satisfies Record<keyof BoardFilter, string>;

export function useBoardFilter() {
  const [params, setParams] = useSearchParams();
  const read = (name: keyof BoardFilter) => params.get(FILTER_PARAMS[name]);
  const filter: BoardFilter = {
    type: TASK_TYPES.find((type: Task["type"]) => type === read("type")) ?? null,
    repo: read("repo") || null,
    criticality: CRITICALITIES.find((level: Criticality) => level === read("criticality")) ?? null,
    onlyYours: read("onlyYours") === "1",
  };
  const change = (name: keyof BoardFilter, value: string) =>
    setParams(
      (current) => {
        if (value) current.set(FILTER_PARAMS[name], value);
        else current.delete(FILTER_PARAMS[name]);
        return current;
      },
      { replace: true },
    );
  const clear = () =>
    setParams(
      (current) => {
        for (const name of Object.values(FILTER_PARAMS)) current.delete(name);
        return current;
      },
      { replace: true },
    );
  const isFiltering =
    filter.type !== null || filter.repo !== null || filter.criticality !== null || filter.onlyYours;
  return { filter, isFiltering, change, clear };
}
