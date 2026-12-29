import {
  BUG_CATEGORY_LABELS,
  type BugSummary,
  CRITICALITY_LABELS,
  SITUATION_LABELS,
} from "@flux/core";
import { SlidersHorizontal } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "../ui/Button.tsx";
import { Input, Select } from "../ui/Field.tsx";
import type { BugFilterName, BugParams } from "./filters.ts";

const TYPING_MS = 100;

const SEVERAL: readonly (readonly [BugFilterName, string, Record<string, string>])[] = [
  ["criticidade", "Toda criticidade", CRITICALITY_LABELS],
  ["situacao", "Toda situação", SITUATION_LABELS],
];
const MORE: readonly (readonly [BugFilterName, string, Record<string, string>])[] = [
  ["categoria", "Categoria", BUG_CATEGORY_LABELS],
  ["fila", "Fila", { "1": "Na fila", "0": "Fora da fila" }],
  ["espera", "Espera", { "1": "Com algo que segura", "0": "Sem nada que segure" }],
  ["comprovacao", "Comprovação", { reproduzido: "Reproduzido", a_confirmar: "A confirmar" }],
  ["lote", "Lote", { "1": "Em lote aberto", "0": "Fora de lote" }],
];
const NAMES: Partial<Record<BugFilterName, string>> = {
  criticidade: "Criticidade",
  situacao: "Situação",
  categoria: "Categoria",
  fila: "Fila",
  espera: "Espera",
  comprovacao: "Comprovação",
  lote: "Lote",
};

const nameOf = (value: string, labels: Record<string, string>): string =>
  value
    .split(",")
    .map((item) => labels[item] ?? item)
    .join(" ou ");

function Choice({
  name,
  any,
  labels,
  counts,
  params: { filter, change },
}: {
  name: BugFilterName;
  any: string;
  labels: Record<string, string>;
  counts?: Readonly<Record<string, number>> | undefined;
  params: BugParams;
}) {
  const value = filter[name] ?? "";
  return (
    <Select
      aria-label={NAMES[name]}
      value={value}
      onChange={({ target }) => change({ [name]: target.value })}
      className="max-w-48"
    >
      <option value="">{any}</option>
      {Object.entries(labels).map(([option, label]) => (
        <option key={option} value={option}>
          {counts ? `${label} (${counts[option] ?? 0})` : label}
        </option>
      ))}
      {value && !(value in labels) && <option value={value}>{nameOf(value, labels)}</option>}
    </Select>
  );
}

function useTyped(value: string, onSettle: (text: string) => void) {
  const [text, setText] = useState(value);
  const [known, setKnown] = useState(value);
  if (value !== known) {
    setKnown(value);
    setText(value);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: só o texto digitado reinicia a espera
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onSettle(text), TYPING_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return { text, setText };
}

function SearchText({ params: { filter, change } }: { params: BugParams }) {
  const { text, setText } = useTyped(filter.q ?? "", (q) => change({ q: q.trim() }));
  return (
    <Input
      type="search"
      aria-label="Buscar"
      placeholder="Buscar nos bugs"
      value={text}
      onChange={({ target }) => setText(target.value)}
      className="max-w-56"
    />
  );
}

function Repository({
  params: { filter, change },
  repositories,
}: {
  params: BugParams;
  repositories: BugSummary["repositories"];
}) {
  const list = useId();
  const chosen = filter.repo ?? "";
  const [text, setText] = useState(chosen);
  const [known, setKnown] = useState(chosen);
  if (chosen !== known) {
    setKnown(chosen);
    setText(chosen);
  }
  const type = (written: string) => {
    setText(written);
    const found = repositories.find(({ repo }) => repo === written.trim());
    if (found || !written.trim()) change({ repo: found?.repo ?? null });
  };
  return (
    <>
      <Input
        type="search"
        list={list}
        aria-label="Repositório"
        placeholder="Todo repositório"
        disabled={repositories.length === 0 && !chosen}
        value={text}
        onChange={({ target }) => type(target.value)}
        onBlur={() => setText(chosen)}
        className="max-w-40"
      />
      <datalist id={list}>
        {repositories.map(({ repo, bugs }) => (
          <option key={repo} value={repo}>
            {bugs}
          </option>
        ))}
      </datalist>
    </>
  );
}

function FoundIn({ params: { filter, change } }: { params: BugParams }) {
  const { text, setText } = useTyped(filter.achadoEm ?? "", (typed) => {
    const key = typed.trim().toUpperCase();
    if (!key || /^EP-\d+$/.test(key)) change({ achadoEm: key });
  });
  return (
    <Input
      type="search"
      aria-label="Achado em"
      placeholder="Achado em EP-n"
      value={text}
      onChange={({ target }) => setText(target.value)}
      className="max-w-40"
    />
  );
}

export function BugFilters({
  params,
  repositories,
  situations,
  total,
}: {
  params: BugParams;
  repositories: BugSummary["repositories"];
  situations: BugSummary["situation"] | undefined;
  total: number | undefined;
}) {
  const { filter, isFiltering, clear } = params;
  const [showsMore, setShowsMore] = useState(false);
  const extra = MORE.filter(([name]) => showsMore || filter[name] !== undefined);
  return (
    <search aria-label="Filtros dos bugs" className="flex flex-wrap items-center gap-2">
      <SearchText params={params} />
      <Repository params={params} repositories={repositories} />
      {SEVERAL.map(([name, any, labels]) => (
        <Choice
          key={name}
          name={name}
          any={any}
          labels={labels}
          counts={name === "situacao" ? situations : undefined}
          params={params}
        />
      ))}
      {extra.map(([name, any, labels]) => (
        <Choice key={name} name={name} any={any} labels={labels} params={params} />
      ))}
      {(showsMore || filter.achadoEm !== undefined) && <FoundIn params={params} />}
      <Button
        variant="quiet"
        icon={SlidersHorizontal}
        aria-expanded={showsMore}
        onClick={() => setShowsMore(!showsMore)}
      >
        {showsMore ? "Menos filtros" : "Mais filtros"}
      </Button>
      {isFiltering && (
        <Button variant="quiet" onClick={clear}>
          Limpar filtros
        </Button>
      )}
      <p role="status" data-total={total} className="ml-auto whitespace-nowrap text-text-muted">
        {total !== undefined && `${total} ${total === 1 ? "bug" : "bugs"}`}
      </p>
    </search>
  );
}
