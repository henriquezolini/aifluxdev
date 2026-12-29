import {
  awaitsChoice,
  type EpicDetail,
  isBlocking,
  isOpenEpicBug,
  isQueued,
  type Task,
} from "@flux/core";
import { useState } from "react";
import { useCommand } from "../api/epics.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { plural } from "../lib/format.ts";
import { CriticalityBadge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Input } from "../ui/Field.tsx";
import { Key } from "../ui/Key.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { FormError } from "./FormError.tsx";

function BugChoice({
  bug,
  companyId,
  isChoosing = false,
}: {
  bug: Task;
  companyId: string;
  isChoosing?: boolean;
}) {
  const isChosen = isChoosing && isQueued(bug);
  const [isDiscarding, setDiscarding] = useState(false);
  const [reason, setReason] = useState("");
  const [isMissing, setMissing] = useState(false);
  const command = useCommand(companyId, { silent: true });
  const discard = () => {
    if (!reason.trim()) return setMissing(true);
    command.mutate({ path: `/tarefas/${bug.key}/descartar`, body: { reason: reason.trim() } });
  };
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="space-y-1.5">
        <p className="font-semibold">
          <Key>{bug.key}</Key> {bug.title}
        </p>
        <CriticalityBadge criticality={bug.criticality} />
        {isChoosing && bug.description && (
          <details>
            <summary className="cursor-pointer font-medium text-accent">Ver o problema</summary>
            <div className="mt-2 border-l-2 border-border pl-4">
              <FormattedText text={bug.description} keepsLines />
            </div>
          </details>
        )}
      </div>
      {isDiscarding ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            discard();
          }}
        >
          <Field label="Por que descartar" error={isMissing && "Escreva o motivo."}>
            <Input
              value={reason}
              onChange={({ target }) => {
                setReason(target.value);
                setMissing(false);
              }}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" loading={command.isPending}>
              Descartar bug
            </Button>
            <Button variant="quiet" onClick={() => setDiscarding(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {isChoosing && (
            <Button
              variant={isChosen ? "primary" : "secondary"}
              aria-pressed={isChosen}
              loading={command.isPending}
              onClick={() =>
                command.mutate({ path: `/tarefas/${bug.key}/fila`, body: { queued: !isChosen } })
              }
            >
              Corrigir agora
            </Button>
          )}
          <Button
            loading={command.isPending}
            onClick={() => command.mutate({ path: `/tarefas/${bug.key}/transferir-para-global` })}
          >
            {isChoosing ? "Deixar para depois" : "Transferir para bugs globais"}
          </Button>
          <Button variant="quiet" onClick={() => setDiscarding(true)}>
            Descartar
          </Button>
        </div>
      )}
      <FormError error={command.error} />
    </li>
  );
}

function ChooseBugs({ detail, onClose }: { detail: EpicDetail; onClose: () => void }) {
  const { epic, tasks } = detail;
  const holding = tasks.filter(isBlocking);
  const waiting = tasks.filter((task) => awaitsChoice(epic, task));
  const listed = tasks.filter(
    (task) =>
      waiting.includes(task) || (isOpenEpicBug(task) && isQueued(task) && !isBlocking(task)),
  );
  const command = useCommand(epic.companyId, { silent: true });
  const postponeAll = async () => {
    for (const { key } of waiting) {
      await command.mutateAsync({ path: `/tarefas/${key}/transferir-para-global` });
    }
  };
  return (
    <Dialog
      title="Escolher o que corrigir agora"
      onClose={onClose}
      footer={
        <>
          {waiting.length > 1 && (
            <Button loading={command.isPending} onClick={() => postponeAll().catch(() => {})}>
              Deixar os {waiting.length} para depois
            </Button>
          )}
          <Button variant={waiting.length === 0 ? "primary" : "secondary"} onClick={onClose}>
            Fechar
          </Button>
        </>
      }
    >
      <div className="mb-5 space-y-2 text-text-muted">
        <p>
          {holding.length === 0
            ? "Nenhum bug impede a entrega."
            : `${plural(holding.length, "bug impede", "bugs impedem")} a entrega e já ${holding.length === 1 ? "está" : "estão"} com o Claude: ${holding.map(({ key }) => key).join(", ")}.`}
        </p>
        <p>O que ficar para depois vai para Bugs globais e não segura este épico.</p>
      </div>
      <FormError error={command.error} />
      {waiting.length === 0 && <p className="mb-5 font-medium">Todos os bugs foram escolhidos.</p>}
      <ul className="divide-y divide-border">
        {listed.map((bug) => (
          <BugChoice key={bug.key} bug={bug} companyId={epic.companyId} isChoosing />
        ))}
      </ul>
    </Dialog>
  );
}

export function BugsDialog(props: { detail: EpicDetail; onClose: () => void }) {
  return props.detail.epic.phase === "executar" ? (
    <ChooseBugs {...props} />
  ) : (
    <DecideBugs {...props} />
  );
}

function DecideBugs({ detail, onClose }: { detail: EpicDetail; onClose: () => void }) {
  const open = detail.tasks.filter(isOpenEpicBug);
  return (
    <Dialog
      title="Decidir os bugs abertos"
      onClose={onClose}
      footer={<Button onClick={onClose}>Fechar</Button>}
    >
      {open.length === 0 ? (
        <p>Todos os bugs foram decididos.</p>
      ) : (
        <>
          <p className="mb-5 text-text-muted">
            O épico só encerra sem bug aberto. O que for transferido continua na lista de bugs
            globais.
          </p>
          <ul className="divide-y divide-border">
            {open.map((bug) => (
              <BugChoice key={bug.key} bug={bug} companyId={detail.epic.companyId} />
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}
