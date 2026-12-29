import {
  approvalEffect,
  type DecisionName,
  type DocumentMeta,
  type Epic,
  type EpicDetail,
  PHASE_LABELS,
  type Phase,
  phasesOf,
  sectionOf,
  VERDICT_LABELS,
} from "@flux/core";
import { type FormEvent, useId, useState } from "react";
import { useCommand } from "../api/epics.ts";
import { useDocumentContent } from "../api/queries.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Select, Textarea } from "../ui/Field.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { showToast } from "../ui/toast-store.ts";
import { latestOfType } from "./documents.ts";
import { FormError } from "./FormError.tsx";

type TextField = { label: string; name: string; missing?: string; hint?: string };
type Spec = {
  effect: (detail: EpicDetail) => string;
  confirm: string;
  done: string;
  field?: TextField;
};

const reason = (label: string): TextField => ({
  label,
  name: "reason",
  missing: "Escreva o motivo.",
});

const SPECS: Record<DecisionName, Spec> = {
  "pedir-revisao": {
    effect: () => "O Claude revisa o plano em uma conversa nova e devolve para você aprovar.",
    confirm: "Pedir revisão",
    done: "Revisão pedida",
    field: { label: "O que a revisão deve olhar", name: "comment" },
  },
  "aprovar-sem-revisao": {
    effect: () => "O plano não passa pela revisão e o Claude já pode executar.",
    confirm: "Aprovar sem revisão",
    done: "Plano aprovado",
    field: reason("Por que dispensar a revisão"),
  },
  "aprovar-plano": {
    effect: () => "O Claude já pode executar as tarefas do plano.",
    confirm: "Aprovar plano",
    done: "Plano aprovado",
  },
  "pedir-ajustes": {
    effect: () => "O plano volta para o Claude, com o que você escrever aqui.",
    confirm: "Pedir ajustes",
    done: "Ajustes pedidos",
    field: { label: "O que mudar no plano", name: "text", missing: "Escreva o que mudar." },
  },
  "aprovar-conferencia": {
    effect: approvalEffect,
    confirm: "Aprovar",
    done: "Conferência aprovada",
  },
  "devolver-conferencia": {
    effect: ({ epic: { round } }) => `O épico volta para Executar, na rodada ${round + 1}.`,
    confirm: "Devolver",
    done: "Épico devolvido para execução",
    field: reason("O que precisa mudar"),
  },
  "iniciar-subida": {
    effect: () => "O épico passa para Subir. Você marca cada passo e o Claude confere.",
    confirm: "Iniciar subida",
    done: "Subida iniciada",
  },
  encerrar: {
    effect: () => "O épico sai da lista de abertos. Dá para reabrir depois.",
    confirm: "Encerrar épico",
    done: "Épico encerrado",
  },
  "voltar-para-execucao": {
    effect: ({ epic: { round } }) =>
      `O épico volta para Executar, na rodada ${round + 1}. Os PRs continuam registrados.`,
    confirm: "Voltar para execução",
    done: "Épico de volta em Executar",
    field: reason("Motivo"),
  },
  reabrir: {
    effect: () => "O épico volta para a lista de abertos, na fase escolhida.",
    confirm: "Reabrir",
    done: "Épico reaberto",
    field: reason("Motivo"),
  },
  "foco-da-conferencia": {
    effect: () =>
      "Diga o que mais preocupa você neste épico. A conversa que for conferir lê isto antes de começar e olha esse ponto primeiro.",
    confirm: "Salvar",
    done: "Anotado para a conferência",
    field: { label: "O que olhar primeiro", name: "verificationFocus" },
  },
};

function VerdictSummary({ epic, report }: { epic: Epic; report: DocumentMeta | undefined }) {
  const { data, isLoading } = useDocumentContent(report);
  const caveats = data && sectionOf(data, "Ressalvas");
  return (
    <div className="space-y-3 rounded-md bg-surface p-4">
      <p>
        <span className="font-semibold">Veredito:</span>{" "}
        {epic.verdict ? VERDICT_LABELS[epic.verdict] : "não informado"}
      </p>
      {isLoading && <Skeleton label="Lendo as ressalvas" lines={2} />}
      {caveats && (
        <div>
          <p className="font-semibold">Ressalvas</p>
          <FormattedText text={caveats} opensAside />
        </div>
      )}
    </div>
  );
}

export function DecisionDialog({
  detail,
  name,
  label,
  suggestion = "",
  onClose,
}: {
  detail: EpicDetail;
  name: DecisionName;
  label: string;
  suggestion?: string;
  onClose: () => void;
}) {
  const { epic, documents } = detail;
  const { effect, confirm, done, field } = SPECS[name];
  const isFocus = name === "foco-da-conferencia";
  const phases = phasesOf(epic.track).filter((phase) => phase !== "encerrado");
  const [text, setText] = useState(isFocus ? (epic.verificationFocus ?? "") : suggestion);
  const [phase, setPhase] = useState<Phase>("executar");
  const [isMissing, setMissing] = useState(false);
  const command = useCommand(epic.companyId, { silent: true });
  const form = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const written = text.trim();
    if (field?.missing && !written) {
      setMissing(true);
      return;
    }
    await command.mutateAsync(
      isFocus
        ? {
            path: `/epicos/${epic.key}`,
            method: "patch",
            body: { verificationFocus: written || null },
          }
        : {
            path: `/epicos/${epic.key}/fase/${name}`,
            body: {
              ...(field && written ? { [field.name]: written } : {}),
              ...(name === "reabrir" ? { phase } : {}),
            },
          },
    );
    showToast({ kind: "success", message: done });
    onClose();
  };

  return (
    <Dialog
      title={label}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={form} variant="primary" loading={command.isPending}>
            {confirm}
          </Button>
        </>
      }
    >
      <form
        id={form}
        onSubmit={(event) => void submit(event).catch(() => {})}
        className="space-y-5"
      >
        <p>{effect(detail)}</p>
        {name === "aprovar-conferencia" && (
          <VerdictSummary epic={epic} report={latestOfType(documents, "conferencia")} />
        )}
        {name === "reabrir" && (
          <Field label="Voltar para a fase">
            <Select value={phase} onChange={({ target }) => setPhase(target.value as Phase)}>
              {phases.map((option) => (
                <option key={option} value={option}>
                  {PHASE_LABELS[option]}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {field && (
          <Field
            label={field.label}
            optional={!field.missing}
            error={isMissing && field.missing ? field.missing : null}
          >
            <Textarea
              value={text}
              onChange={({ target }) => {
                setText(target.value);
                setMissing(false);
              }}
            />
          </Field>
        )}
        <FormError error={command.error} />
      </form>
    </Dialog>
  );
}
