import { CRITICALITIES, CRITICALITY_LABELS } from "@flux/core";
import type { ReactNode } from "react";
import { Button } from "../ui/Button.tsx";
import { Select } from "../ui/Field.tsx";
import type { useBoardFilter } from "./filters.ts";

export function Filters({
  controls: { filter, isFiltering, change, clear },
  repos,
  shown,
  total,
  children,
}: {
  controls: ReturnType<typeof useBoardFilter>;
  repos: readonly string[];
  shown: number;
  total: number;
  children?: ReactNode;
}) {
  return (
    <search className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label="Filtros do quadro">
      <Select
        aria-label="Tipo"
        value={filter.type ?? ""}
        onChange={({ target }) => change("type", target.value)}
        className="max-w-44"
      >
        <option value="">Etapas e bugs</option>
        <option value="etapa">Só etapas</option>
        <option value="bug">Só bugs</option>
      </Select>
      <Select
        aria-label="Repositório"
        value={filter.repo ?? ""}
        onChange={({ target }) => change("repo", target.value)}
        className="max-w-52"
      >
        <option value="">Todo repositório</option>
        {repos.map((repo) => (
          <option key={repo} value={repo}>
            {repo}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Criticidade"
        value={filter.criticality ?? ""}
        onChange={({ target }) => change("criticality", target.value)}
        className="max-w-48"
      >
        <option value="">Toda criticidade</option>
        {CRITICALITIES.map((level) => (
          <option key={level} value={level}>
            {CRITICALITY_LABELS[level]}
          </option>
        ))}
      </Select>
      <label className="flex h-9 items-center gap-2 px-1 font-medium">
        <input
          type="checkbox"
          checked={filter.onlyYours}
          onChange={({ target }) => change("onlyYours", target.checked ? "1" : "")}
          className="size-4 accent-accent"
        />
        Só o que é meu
      </label>
      {isFiltering && (
        <>
          <Button variant="quiet" onClick={clear}>
            Limpar filtros
          </Button>
          <p role="status" className="text-text-muted">
            Mostrando {shown} de {total}
          </p>
        </>
      )}
      <div className="ml-auto">{children}</div>
    </search>
  );
}
