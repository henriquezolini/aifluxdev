import { type EpicDetail, isOpenEpicBug, type Task } from "@flux/core";
import { useState } from "react";
import { useCommand } from "../api/epics.ts";
import { CriticalityBadge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Input } from "../ui/Field.tsx";
import { Key } from "../ui/Key.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { FormError } from "./FormError.tsx";

function BugChoice({ bug, companyId }: { bug: Task; companyId: string }) {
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
          <Button
            loading={command.isPending}
            onClick={() => command.mutate({ path: `/tarefas/${bug.key}/transferir-para-global` })}
          >
            Transferir para bugs globais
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

export function BugsDialog({ detail, onClose }: { detail: EpicDetail; onClose: () => void }) {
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
