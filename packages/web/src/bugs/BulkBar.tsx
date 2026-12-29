import { type BugCard, canQueue, isClosedTask, isQueued, type TaskDecisionName } from "@flux/core";
import { Check, Copy, X } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { type BugCall, type BugFailure, useBugCommand, useQueueBugs } from "../api/bugs.ts";
import { plural } from "../lib/format.ts";
import { Button, IconButton } from "../ui/Button.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Field, Select, Textarea } from "../ui/Field.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { showToast } from "../ui/toast-store.ts";
import { useCopy } from "../ui/use-copy.ts";

const canDo = (bug: BugCard, name: TaskDecisionName): boolean =>
  bug.choices.some((choice) => choice.name === name && choice.blocked === null);

function DiscardDialog({
  bugs,
  total,
  isPending,
  onDiscard,
  onClose,
}: {
  bugs: readonly BugCard[];
  total: number;
  isPending: boolean;
  onDiscard: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [isMissing, setMissing] = useState(false);
  const form = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim()) onDiscard(reason.trim());
    else setMissing(true);
  };
  const label = `Descartar ${plural(bugs.length, "bug", "bugs")}`;
  return (
    <Dialog
      title={label}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={form} variant="primary" loading={isPending}>
            {label}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={submit} className="space-y-5">
        <p>
          Saem da lista e ficam no filtro de situação Descartado. Dá para restaurar um a um.
          {bugs.length < total &&
            ` Dos ${total} selecionados, ${total - bugs.length} não podem ser descartados.`}
        </p>
        <Field label="Por que descartar" error={isMissing && "Escreva o motivo."}>
          <Textarea
            value={reason}
            onChange={({ target }) => {
              setReason(target.value);
              setMissing(false);
            }}
          />
        </Field>
        <ul className="divide-y divide-border rounded-md border border-border">
          {bugs.map(({ key, title }) => (
            <li key={key} className="px-3 py-2">
              <span className="font-mono text-text-muted">{key}</span> {title}
            </li>
          ))}
        </ul>
      </form>
    </Dialog>
  );
}

export function BulkBar({
  bugs,
  companyId,
  onClear,
}: {
  bugs: readonly BugCard[];
  companyId: string;
  onClear: () => void;
}) {
  const command = useBugCommand(companyId);
  const queue = useQueueBugs(companyId);
  const { isCopied, copy } = useCopy("abra um bug por vez e copie o atalho de lá.");
  const [failures, setFailures] = useState<BugFailure[]>([]);
  const [isDiscarding, setDiscarding] = useState(false);
  const [hasQueued, setHasQueued] = useState(false);

  const total = bugs.length;
  const startable = bugs.filter(canQueue);
  const queued = bugs.filter(isQueued);
  const approvable = bugs.filter((bug) => canDo(bug, "aprovar"));
  const discardable = bugs.filter((bug) => canDo(bug, "descartar"));
  const plannable = bugs.filter((bug) => !isClosedTask(bug));
  const isPending = command.isPending || queue.isPending;

  const report = (failed: BugFailure[], sent: number, done: (count: number) => string) => {
    setFailures(failed);
    if (sent > failed.length) {
      showToast({ kind: "success", message: done(sent - failed.length) });
    }
  };
  const send = (calls: BugCall[], done: (count: number) => string) =>
    command.mutate(calls, {
      onSuccess: (failed) => {
        report(failed, calls.length, done);
        setDiscarding(false);
      },
    });
  const changeQueue = (isIn: boolean) => {
    const taskKeys = (isIn ? startable : queued).map(({ key }) => key);
    queue.mutate(
      { taskKeys, queued: isIn },
      {
        onSuccess: (failed) => {
          report(
            failed,
            taskKeys.length,
            (count) => `${plural(count, "bug", "bugs")} ${isIn ? "na fila" : "fora da fila"}`,
          );
          setHasQueued(isIn);
        },
      },
    );
  };

  return (
    <section
      aria-label="Ações com os selecionados"
      className="sticky bottom-4 z-20 mt-4 space-y-2 rounded-lg border border-border-strong bg-surface-raised px-4 py-3 shadow-lg"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="mr-2 flex items-center gap-1 font-semibold">
          {plural(total, "selecionado", "selecionados")}
          <IconButton icon={X} label="Limpar a seleção" onClick={onClear} />
        </p>
        {startable.length > queued.length || queued.length === 0 ? (
          <Button
            variant="primary"
            disabled={startable.length === 0}
            title={startable.length === 0 ? "Só bug em A fazer entra na fila" : undefined}
            loading={queue.isPending}
            onClick={() => changeQueue(true)}
          >
            Corrigir agora
          </Button>
        ) : null}
        {queued.length > 0 && (
          <Button loading={queue.isPending} onClick={() => changeQueue(false)}>
            Tirar da fila
          </Button>
        )}
        <Button
          disabled={approvable.length === 0}
          title={approvable.length === 0 ? "Só bug conferido pode ser aprovado" : undefined}
          loading={command.isPending}
          onClick={() =>
            send(
              approvable.map(({ key, version }) => ({
                key,
                path: `/tarefas/${key}/aprovar`,
                body: { version },
              })),
              (count) => plural(count, "bug aprovado", "bugs aprovados"),
            )
          }
        >
          Aprovar
        </Button>
        <Select
          aria-label="Definir prioridade"
          value=""
          disabled={isPending || plannable.length === 0}
          onChange={({ target }) => {
            const priority = target.value === "sem" ? null : Number(target.value);
            send(
              plannable.map(({ key, version }) => ({
                key,
                path: `/tarefas/${key}`,
                method: "patch",
                body: { priority, version },
              })),
              (count) =>
                `${plural(count, "bug", "bugs")} ${priority ? `com prioridade ${priority}` : "sem prioridade"}`,
            );
          }}
          className="max-w-48"
        >
          <option value="">Definir prioridade</option>
          {["1", "2", "3", "4"].map((priority) => (
            <option key={priority} value={priority}>
              Prioridade {priority}
            </option>
          ))}
          <option value="sem">Sem prioridade</option>
        </Select>
        <Button
          variant="danger"
          disabled={discardable.length === 0}
          onClick={() => setDiscarding(true)}
        >
          Descartar
        </Button>
        <Button
          variant="quiet"
          icon={isCopied ? Check : Copy}
          className="ml-auto"
          onClick={() => void copy(`/flux:bugs ${bugs.map(({ key }) => key).join(" ")}`)}
        >
          {isCopied ? "Atalho copiado" : "Copiar atalho com os selecionados"}
        </Button>
      </div>
      {approvable.length > 0 && approvable.length < total && (
        <p className="text-text-muted">
          {approvable.length} de {total} podem ser aprovados.
        </p>
      )}
      {hasQueued && queued.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          Na fila. Para corrigir, digite no Claude Code:
          <CommandLine command="/flux:bugs" />
        </p>
      )}
      {failures.length > 0 && (
        <ul role="alert" className="max-h-24 overflow-y-auto text-danger">
          {failures.map(({ key, message }) => (
            <li key={key}>
              <span className="font-mono">{key}</span> não mudou. {message}
            </li>
          ))}
        </ul>
      )}
      {isDiscarding && (
        <DiscardDialog
          bugs={discardable}
          total={total}
          isPending={command.isPending}
          onClose={() => setDiscarding(false)}
          onDiscard={(reason) =>
            send(
              discardable.map(({ key, version }) => ({
                key,
                path: `/tarefas/${key}/descartar`,
                body: { reason, version },
              })),
              (count) => plural(count, "bug descartado", "bugs descartados"),
            )
          }
        />
      )}
    </section>
  );
}
