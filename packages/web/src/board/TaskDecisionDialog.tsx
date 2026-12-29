import type { TaskCard, TaskDecision, TaskDecisionName } from "@flux/core";
import { type FormEvent, useId, useState } from "react";
import { FormError } from "../epic/FormError.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Textarea } from "../ui/Field.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import type { Outcome, useTaskDecisions } from "./use-task-decisions.ts";

type Texts = { effect: string; field?: string };

const TEXTS: Partial<Record<TaskDecisionName, Texts>> = {
  devolver: {
    effect: "Volta para A fazer. O Claude lê o motivo quando assumir de novo.",
    field: "O que precisa mudar",
  },
  "aprovar-sem-conferencia": {
    effect: "Aprova o trabalho sem que outra conversa confira. Um erro aqui só aparece depois.",
    field: "Por que dispensar a conferência",
  },
  descartar: {
    effect: "Sai do quadro e do plano. Dá para restaurar depois.",
    field: "Por que descartar",
  },
  "transferir-para-global": {
    effect:
      "Sai deste épico e vai para Bugs globais, em A fazer. Deixa de segurar a entrega do épico.",
  },
};

export type Pending = {
  task: Pick<TaskCard, "key" | "version">;
  choice: TaskDecision;
  suggestion?: string | undefined;
};

export function TaskDecisionDialog({
  pending: { task, choice, suggestion = "" },
  decisions: { decide, isPending, error },
  onClose,
  onDone,
}: {
  pending: Pending;
  decisions: ReturnType<typeof useTaskDecisions>;
  onClose: () => void;
  onDone: (outcome: Outcome) => void;
}) {
  const [reason, setReason] = useState(suggestion);
  const [isMissing, setMissing] = useState(false);
  const form = useId();
  const texts = TEXTS[choice.name];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const written = reason.trim();
    if (choice.needsReason && !written) {
      setMissing(true);
      return;
    }
    const outcome = await decide({ task, choice, reason: written });
    if (outcome !== "falhou") onDone(outcome);
  };

  return (
    <Dialog
      title={`${choice.label} ${task.key}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={form} variant="primary" loading={isPending}>
            {choice.name === "transferir-para-global" ? "Transferir" : choice.label}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={submit} className="space-y-5">
        <p>{texts?.effect}</p>
        {choice.needsReason && (
          <Field label={texts?.field ?? "Motivo"} error={isMissing && "Escreva o motivo."}>
            <Textarea
              value={reason}
              onChange={({ target }) => {
                setReason(target.value);
                setMissing(false);
              }}
            />
          </Field>
        )}
        <FormError error={error} />
      </form>
    </Dialog>
  );
}
