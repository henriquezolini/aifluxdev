import {
  actionLabel,
  type ReleaseDecision,
  type ReleaseDecisionName,
  type ReleaseDetail,
  turnOf,
} from "@flux/core";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useCommand } from "../api/epics.ts";
import { publishPath } from "../bugs/links.ts";
import { Band } from "../epic/Band.tsx";
import { FormError } from "../epic/FormError.tsx";
import { ClaudeState } from "../epic/NextStrip.tsx";
import { useMarkStep } from "../epic/use-mark-step.ts";
import { formatDateTime, withoutMarks } from "../lib/format.ts";
import { Button } from "../ui/Button.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { showToast } from "../ui/toast-store.ts";

const TEXTS: Record<ReleaseDecisionName, { effect: string; done: string }> = {
  "iniciar-subida": {
    effect:
      "Confirme que o pedido foi aprovado e que os PRs podem ser mergeados. Os passos passam a aparecer aqui, um de cada vez.",
    done: "Subida iniciada",
  },
  encerrar: {
    effect: "Todos os passos foram conferidos. O lote vai para Encerrados.",
    done: "Lote encerrado",
  },
  cancelar: {
    effect: "O lote é desfeito e os bugs voltam para Prontos para publicar.",
    done: "Lote cancelado",
  },
};

function DecisionConfirm({
  release: { key, companyId },
  decision: { name, label },
  onClose,
}: {
  release: ReleaseDetail["release"];
  decision: ReleaseDecision;
  onClose: () => void;
}) {
  const command = useCommand(companyId, { silent: true });
  const navigate = useNavigate();
  const { effect, done } = TEXTS[name];
  const confirm = () =>
    command.mutate(
      { path: `/lotes/${key}/${name}` },
      {
        onSuccess: () => {
          showToast({ kind: "success", message: done });
          if (name === "cancelar") navigate(publishPath(companyId), { replace: true });
          onClose();
        },
      },
    );
  return (
    <Dialog
      title={`${label} de ${key}`.replace("lote de ", "lote ")}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Voltar</Button>
          <Button variant="primary" loading={command.isPending} onClick={confirm}>
            {label}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p>{effect}</p>
        <FormError error={command.error} />
      </div>
    </Dialog>
  );
}

export function ReleaseStrip({ detail }: { detail: ReleaseDetail }) {
  const { release, bugs, nextActions, decisions, markable } = detail;
  const mark = useMarkStep(release);
  const [deciding, setDeciding] = useState<ReleaseDecision | null>(null);
  const [headline] = nextActions;
  const claude = nextActions.find(({ actor }) => actor === "claude");
  const forward = decisions.find(({ name }) => name !== "cancelar");
  const cancel = decisions.find(({ name }) => name === "cancelar");
  const turn = turnOf(nextActions);
  const isReady = forward?.blocked === null;
  const step =
    headline?.code === "fazer_preparo"
      ? ({ kind: "preparo", n: markable.preparo } as const)
      : headline?.code === "fazer_passo"
        ? ({ kind: "passo", n: markable.passo } as const)
        : null;
  return (
    <>
      <Band
        turn={turn}
        title={
          headline?.title ??
          (release.closedAt ? `Encerrado em ${formatDateTime(release.closedAt)}` : "Nada a fazer")
        }
        controls={
          <>
            {claude && <ClaudeState action={claude} tasks={bugs} />}
            {forward && isReady && (
              <Button variant="primary" onClick={() => setDeciding(forward)}>
                {forward.label}
              </Button>
            )}
            {headline && step && step.n !== null && (
              <Button
                variant="primary"
                loading={mark.isPending}
                onClick={() => step.n !== null && mark.mutate({ kind: step.kind, n: step.n })}
              >
                {actionLabel(headline.code)}
              </Button>
            )}
            {cancel && (
              <Menu
                label="Outras decisões"
                items={[
                  {
                    label: cancel.label,
                    blocked: cancel.blocked ?? undefined,
                    onSelect: () => setDeciding(cancel),
                  },
                ]}
              />
            )}
          </>
        }
      >
        {headline && <p className="max-w-prose text-text-muted">{withoutMarks(headline.detail)}</p>}
        {release.status === "publicado" && forward?.blocked && (
          <p className="max-w-prose text-text-muted">{forward.blocked}</p>
        )}
      </Band>
      {deciding && (
        <DecisionConfirm release={release} decision={deciding} onClose={() => setDeciding(null)} />
      )}
    </>
  );
}
