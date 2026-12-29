import {
  type PrSection,
  type PrStandard,
  type PrStandardDraft,
  prSections,
  prSkeleton,
  sectionGuidance,
  writePrStandard,
} from "@flux/core";
import { ArrowDown, ArrowUp, CircleAlert, Plus, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button, IconButton } from "../ui/Button.tsx";
import { Input, Textarea } from "../ui/Field.tsx";

type Row = PrSection & { id: number };
type State = Omit<PrStandardDraft, "sections" | "forbiddenTerms"> & { rows: Row[]; terms: string };

function initialState(prStandard: PrStandard): State {
  const { sections, general } = prSections({ prStandard });
  return {
    rows: sections.map((section, id) => ({ ...section, id })),
    general,
    terms: prStandard.forbiddenTerms.join("\n"),
  };
}

export function PrStandardEditor({
  value,
  commitPattern,
  error,
  disabled = false,
  onChange,
}: {
  value: PrStandard;
  commitPattern: string;
  error: string | undefined;
  disabled?: boolean;
  onChange: (value: PrStandard) => void;
}) {
  const [state, setState] = useState(() => initialState(value));
  const [focusId, setFocusId] = useState<number | null>(null);
  const nextId = useRef(state.rows.length);
  const base = useId();
  const { rows, general, terms } = state;

  const change = (patch: Partial<State>) => {
    const next = { ...state, ...patch };
    setState(next);
    onChange(
      writePrStandard({
        sections: next.rows,
        general: next.general,
        forbiddenTerms: next.terms.split("\n"),
      }),
    );
  };
  const edit = (id: number, patch: Partial<PrSection>) =>
    change({ rows: rows.map((row) => (row.id === id ? { ...row, ...patch } : row)) });
  const move = (index: number, step: number) => {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    if (row) next.splice(index + step, 0, row);
    change({ rows: next });
  };
  const add = () => {
    const id = nextId.current++;
    setFocusId(id);
    change({ rows: [...rows, { id, name: "", guidance: "" }] });
  };
  const skeleton = prSkeleton({ commitPattern, prStandard: value });

  return (
    <fieldset disabled={disabled} className="min-w-0 border-t border-border pt-6">
      <legend className="float-left w-full font-semibold">Padrão de PR</legend>
      <p className="clear-both max-w-prose text-text-muted">
        As seções que toda descrição de PR precisa ter, na ordem, e o que escrever em cada uma. PR
        sem uma delas não é registrado.
      </p>
      <div className="mt-4 space-y-6">
        <div className="min-w-0">
          <ol className="space-y-2">
            {rows.map(({ id, name, guidance }, index) => (
              <li key={id} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-2">
                <span className="pt-2 text-right text-text-muted">{index + 1}</span>
                <div className="grid gap-2 md:grid-cols-[13rem_minmax(0,1fr)]">
                  <Input
                    aria-label={`Nome da seção ${index + 1}`}
                    autoFocus={id === focusId}
                    value={name}
                    onChange={({ target }) => edit(id, { name: target.value })}
                  />
                  <Textarea
                    aria-label={`Orientação da seção ${index + 1}`}
                    height="min-h-9 max-h-60"
                    rows={1}
                    placeholder={name.trim() ? sectionGuidance(name) : "O que escrever nela"}
                    value={guidance}
                    onChange={({ target }) => edit(id, { guidance: target.value })}
                  />
                </div>
                <div className="flex">
                  <IconButton
                    icon={ArrowUp}
                    label={`Subir a seção ${name || index + 1}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  />
                  <IconButton
                    icon={ArrowDown}
                    label={`Descer a seção ${name || index + 1}`}
                    disabled={index === rows.length - 1}
                    onClick={() => move(index, 1)}
                  />
                  <IconButton
                    icon={Trash2}
                    label={`Remover a seção ${name || index + 1}`}
                    onClick={() => change({ rows: rows.filter((row) => row.id !== id) })}
                  />
                </div>
              </li>
            ))}
          </ol>
          {error && (
            <p role="alert" className="mt-2 flex items-center gap-1.5 text-danger">
              <CircleAlert aria-hidden className="size-4" />
              {error}
            </p>
          )}
          <Button icon={Plus} onClick={add} className="mt-3">
            Acrescentar seção
          </Button>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div>
              <label htmlFor={`${base}-geral`} className="mb-2 block font-semibold">
                Orientação geral
              </label>
              <Textarea
                id={`${base}-geral`}
                value={general}
                onChange={({ target }) => change({ general: target.value })}
              />
            </div>
            <div>
              <label htmlFor={`${base}-termos`} className="mb-2 block font-semibold">
                Termos proibidos, um por linha
              </label>
              <Textarea
                id={`${base}-termos`}
                mono
                value={terms}
                onChange={({ target }) => change({ terms: target.value })}
              />
            </div>
          </div>
        </div>
        <section
          aria-label="Pré-visualização do PR"
          className="min-w-0 rounded-md bg-surface p-4 ring-1 ring-border ring-inset"
        >
          <h3 className="font-medium text-text-muted">Como o PR fica</h3>
          <p className="mt-2 border-b border-border pb-2 wrap-break-word">
            <span className="font-semibold">Título</span>, {skeleton.title}
          </p>
          {skeleton.sections.map(({ name, guidance }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a prévia só espelha a lista ao lado
            <div key={index} className="mt-3">
              <p className="font-mono font-medium wrap-break-word">## {name}</p>
              <p className="text-text-muted">{guidance}</p>
            </div>
          ))}
        </section>
      </div>
    </fieldset>
  );
}
