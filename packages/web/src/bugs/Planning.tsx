import {
  type Bug,
  CRITICALITIES,
  CRITICALITY_LABELS,
  isClosedTask,
  type TaskDetail,
} from "@flux/core";
import { type FormEvent, useState } from "react";
import { useCommand } from "../api/epics.ts";
import { Facts, Section } from "../board/parts.tsx";
import { FormError } from "../epic/FormError.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Input, Select, Textarea } from "../ui/Field.tsx";
import { showToast } from "../ui/toast-store.ts";

type Draft = Record<"criticality" | "priority" | "code" | "group" | "waitingOn", string>;

const PRIORITIES = ["1", "2", "3", "4"] as const;

const writtenIn = (bug: Bug): Draft => ({
  criticality: bug.criticality,
  priority: String(bug.priority ?? ""),
  code: bug.code ?? "",
  group: bug.group ?? "",
  waitingOn: bug.waitingOn ?? "",
});

const fieldValue = (field: string, text: string): string | number | null => {
  const written = text.trim();
  if (field === "priority") return written ? Number(written) : null;
  return written || null;
};

export function Planning({ bug, companyId }: { bug: Bug & TaskDetail; companyId: string }) {
  const saved = writtenIn(bug);
  const [draft, setDraft] = useState<Partial<Draft>>({});
  const command = useCommand(companyId, { silent: true });
  const shown = { ...saved, ...draft };
  const changed = Object.entries(draft).filter(
    ([field, text]) => text.trim() !== saved[field as keyof Draft],
  );
  const change = (field: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((current) => ({ ...current, [field]: event.target.value }));

  const send = (edit: Record<string, unknown>) =>
    command.mutate(
      { method: "patch", path: `/tarefas/${bug.key}`, body: { ...edit, version: bug.version } },
      {
        onSuccess: () => {
          setDraft({});
          showToast({ kind: "success", message: `Planejamento de ${bug.key} salvo` });
        },
      },
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(Object.fromEntries(changed.map(([field, text]) => [field, fieldValue(field, text)])));
  };

  if (isClosedTask(bug)) {
    return (
      <Section title="Planejamento">
        {[saved.priority, saved.code, saved.group, saved.waitingOn].some(Boolean) && (
          <div className="mb-3">
            <Facts
              items={[
                ["Prioridade", saved.priority],
                ["Código da tarefa", saved.code],
                ["Grupo", saved.group],
                ["O que segura", saved.waitingOn],
              ]}
            />
          </div>
        )}
        <p className="text-text-muted">
          {bug.status === "done"
            ? "Bug aprovado não muda de planejamento."
            : "Restaure o bug para mudar o planejamento."}
        </p>
      </Section>
    );
  }

  return (
    <Section title="Planejamento">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Criticidade"
          aside={
            !bug.severityConfirmed && (
              <span className="flex flex-wrap items-center justify-between gap-2">
                A confirmar por você
                <Button
                  size="sm"
                  aria-label={`Confirmar a criticidade ${CRITICALITY_LABELS[bug.criticality]}`}
                  onClick={() => send({ criticality: bug.criticality })}
                >
                  Confirmar
                </Button>
              </span>
            )
          }
        >
          <Select value={shown.criticality} onChange={change("criticality")}>
            {CRITICALITIES.map((level) => (
              <option key={level} value={level}>
                {CRITICALITY_LABELS[level]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Prioridade">
          <Select value={shown.priority} onChange={change("priority")}>
            <option value="">Sem prioridade</option>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Código da tarefa">
          <Input value={shown.code} onChange={change("code")} placeholder="Número no Jira" />
        </Field>
        <Field label="Grupo">
          <Input
            value={shown.group}
            onChange={change("group")}
            placeholder="Bugs que saem na mesma branch"
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="O que segura" hint="Com algo escrito aqui, o bug fica fora da fila.">
            <Textarea
              value={shown.waitingOn}
              onChange={change("waitingOn")}
              height="min-h-9 max-h-40"
            />
          </Field>
        </div>
        {command.error && (
          <div className="sm:col-span-2">
            <FormError error={command.error} />
          </div>
        )}
        {changed.length > 0 && (
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="quiet" onClick={() => setDraft({})}>
              Desfazer
            </Button>
            <Button type="submit" variant="primary" loading={command.isPending}>
              Salvar planejamento
            </Button>
          </div>
        )}
      </form>
    </Section>
  );
}
