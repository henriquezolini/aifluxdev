import {
  type EpicRequest,
  isApproval,
  isStale,
  PENDENCY_KIND_LABELS,
  type Pendency,
  type PendencyChanges,
  PROPOSAL_OUTCOME_LABELS,
  type Proposal,
  type ProposalAction,
} from "@flux/core";
import { type ReactNode, useId, useState } from "react";
import { useCommand } from "../api/epics.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { plural } from "../lib/format.ts";
import { Button } from "../ui/Button.tsx";
import { Key } from "../ui/Key.tsx";
import { Dialog, FullDialog } from "../ui/Overlay.tsx";
import { showToast } from "../ui/toast-store.ts";
import { FormError } from "./FormError.tsx";
import { holdsText } from "./PendencyDialog.tsx";

const GROUPS: readonly { action: ProposalAction; title: string }[] = [
  { action: "encerrar", title: "Encerrar sem resposta" },
  { action: "responder", title: "Responder" },
  { action: "juntar", title: "Juntar com outra" },
  { action: "reescrever", title: "Reescrever" },
  { action: "manter", title: "Manter como está" },
];

const LEAVES: readonly ProposalAction[] = ["encerrar", "responder"];

const FIELDS: readonly {
  field: keyof PendencyChanges;
  label: string;
  show: (pendency: Pendency) => string;
}[] = [
  { field: "title", label: "Título", show: ({ title }) => title },
  { field: "kind", label: "Tipo", show: ({ kind }) => PENDENCY_KIND_LABELS[kind] },
  { field: "detail", label: "Detalhe", show: ({ detail }) => detail },
  { field: "options", label: "Opções", show: ({ options }) => options.join("; ") },
  {
    field: "recommendation",
    label: "Recomendação",
    show: ({ recommendation }) => recommendation ?? "",
  },
  { field: "whoDecides", label: "Quem decide", show: ({ whoDecides }) => whoDecides ?? "" },
  { field: "blocks", label: "O que segura", show: holdsText },
];

function Rewriting({ before, changes }: { before: Pendency; changes: PendencyChanges }) {
  const after = { ...before, ...changes } as Pendency;
  const changed = FIELDS.filter(({ show }) => show(before) !== show(after));
  return (
    <dl className="space-y-3">
      {changed.map(({ field, label, show }) => (
        <div key={field}>
          <dt className="font-medium">{label}</dt>
          <dd className="mt-1 grid gap-x-4 gap-y-1 md:grid-cols-2">
            <p className="whitespace-pre-line text-text-muted">
              <span className="font-medium">Hoje:</span> {show(before) || "vazio"}
            </p>
            <p className="whitespace-pre-line">
              <span className="font-medium">Passa a ser:</span> {show(after) || "vazio"}
            </p>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function effectOf(proposal: Proposal, pendencies: readonly Pendency[]): ReactNode {
  const { action, before, answer, into, changes } = proposal;
  if (action === "reescrever" && changes) return <Rewriting before={before} changes={changes} />;
  if (action === "responder") {
    return (
      <p className="whitespace-pre-line">
        <span className="font-medium">Resposta:</span> {answer}
      </p>
    );
  }
  if (action === "juntar") {
    return (
      <p>
        <span className="font-medium">Continua em</span> <Key>{into ?? ""}</Key>{" "}
        {pendencies.find(({ key }) => key === into)?.title}
      </p>
    );
  }
  return null;
}

function ProposalRow({
  proposal,
  pendencies,
  isChecked,
  onToggle,
}: {
  proposal: Proposal;
  pendencies: readonly Pendency[];
  isChecked: boolean;
  onToggle: () => void;
}) {
  const id = useId();
  const { pendencyKey, before, reason, outcome } = proposal;
  const stale =
    outcome === null &&
    isStale(
      proposal,
      pendencies.find(({ key }) => key === pendencyKey),
    );
  const hasChoice = isApproval(proposal) && outcome === null;
  const name = (
    <>
      <Key>{pendencyKey}</Key> {before.title}
    </>
  );
  return (
    <li data-proposal={pendencyKey} className="flex gap-3 px-4 py-4">
      {hasChoice && (
        <input
          id={id}
          type="checkbox"
          checked={isChecked && !stale}
          disabled={stale}
          onChange={onToggle}
          className="mt-0.5 size-4 shrink-0 accent-accent"
        />
      )}
      <div className="min-w-0 grow space-y-2">
        {hasChoice ? (
          <label htmlFor={id} className="block font-semibold">
            {name}
          </label>
        ) : (
          <p className="font-semibold">{name}</p>
        )}
        <p className="whitespace-pre-line">{reason}</p>
        {effectOf(proposal, pendencies)}
        {LEAVES.includes(proposal.action) && before.blocks.scope !== "nada" && (
          <p className="text-text-muted">{holdsText(before)} Aprovada, deixa de segurar.</p>
        )}
        {outcome !== null && isApproval(proposal) && (
          <p className="font-medium text-text-muted">{PROPOSAL_OUTCOME_LABELS[outcome]}.</p>
        )}
        {stale && (
          <p className="text-warning">
            Esta pendência mudou depois da resposta, e a proposta não vale mais.
          </p>
        )}
        <details>
          <summary className="w-fit cursor-pointer text-text-muted">Ver a pendência</summary>
          <div className="mt-2 space-y-2 rounded-md bg-surface p-3">
            {before.detail && <FormattedText text={before.detail} keepsLines opensAside />}
            {before.options.length > 0 && <p>Opções: {before.options.join("; ")}.</p>}
            {before.recommendation && <p>Recomendação: {before.recommendation}.</p>}
            <p className="text-text-muted">
              {PENDENCY_KIND_LABELS[before.kind]}. {holdsText(before)}
            </p>
          </div>
        </details>
      </div>
    </li>
  );
}

export function RequestReview({
  companyId,
  request,
  pendencies,
  onClose,
}: {
  companyId: string;
  request: EpicRequest;
  pendencies: readonly Pendency[];
  onClose: () => void;
}) {
  const { key, text, answer, answeredAt, proposals, status } = request;
  const [refusedKeys, setRefused] = useState<ReadonlySet<string>>(new Set());
  const command = useCommand(companyId, { silent: true });
  const isPending = status === "respondido";
  const choices = proposals.filter(
    (proposal) =>
      isApproval(proposal) &&
      !isStale(
        proposal,
        pendencies.find((item) => item.key === proposal.pendencyKey),
      ),
  );
  const accepted = choices
    .map(({ pendencyKey }) => pendencyKey)
    .filter((item) => !refusedKeys.has(item));

  const toggle = (keys: readonly string[], isAccepted: boolean) =>
    setRefused((current) => {
      const next = new Set(current);
      for (const item of keys) {
        if (isAccepted) next.delete(item);
        else next.add(item);
      }
      return next;
    });
  const conclude = async () => {
    await command.mutateAsync({ path: `/pedidos/${key}/concluir`, body: { accepted, answeredAt } });
    showToast({ kind: "success", message: `${key} concluído` });
    onClose();
  };
  const label =
    accepted.length > 0
      ? `Aprovar ${plural(accepted.length, "proposta", "propostas")}`
      : choices.length > 0
        ? "Concluir sem aprovar"
        : "Concluir pedido";

  const Shell = proposals.length > 0 ? FullDialog : Dialog;
  return (
    <Shell
      title={`Resposta de ${key}`}
      onClose={onClose}
      footer={
        <>
          {isPending && choices.length > 0 && (
            <p className="mr-auto text-text-muted">
              {accepted.length} de{" "}
              {plural(choices.length, "proposta marcada", "propostas marcadas")}. O que ficar
              desmarcado continua como está.
            </p>
          )}
          <Button onClick={onClose}>{isPending ? "Ler depois" : "Fechar"}</Button>
          {isPending && (
            <Button
              variant="primary"
              loading={command.isPending}
              onClick={() => void conclude().catch(() => {})}
            >
              {label}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <FormError error={command.error} />
        <section aria-label="Pedido" className="rounded-md bg-surface p-4">
          <h3 className="font-semibold">O que você pediu</h3>
          <p className="mt-1 max-w-prose whitespace-pre-line">{text}</p>
        </section>
        {answer && <FormattedText text={answer} opensAside />}
        {GROUPS.map(({ action, title }) => {
          const items = proposals.filter((item) => item.action === action);
          if (items.length === 0) return null;
          const keys = items.map(({ pendencyKey }) => pendencyKey);
          const isAnyOn = keys.some((item) => accepted.includes(item));
          return (
            <section
              key={action}
              aria-label={title}
              className="rounded-md border border-border-strong"
            >
              <div className="flex min-h-11 items-center gap-4 rounded-t-md bg-surface px-4 py-1.5">
                <h3 className="grow font-semibold">
                  {title}{" "}
                  <span className="font-normal text-text-muted tabular-nums">{items.length}</span>
                </h3>
                {isPending && action !== "manter" && items.length > 1 && (
                  <Button variant="quiet" size="sm" onClick={() => toggle(keys, !isAnyOn)}>
                    {isAnyOn ? "Desmarcar todas" : "Marcar todas"}
                  </Button>
                )}
              </div>
              <ul className="divide-y divide-border border-t border-border">
                {items.map((proposal) => (
                  <ProposalRow
                    key={proposal.pendencyKey}
                    proposal={proposal}
                    pendencies={pendencies}
                    isChecked={!refusedKeys.has(proposal.pendencyKey)}
                    onToggle={() =>
                      toggle([proposal.pendencyKey], refusedKeys.has(proposal.pendencyKey))
                    }
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </Shell>
  );
}
