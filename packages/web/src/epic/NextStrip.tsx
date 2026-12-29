import {
  type Action,
  actionLabel,
  type DeployStep,
  type EpicDecision,
  type EpicDetail,
  type Task,
  troubledPullRequests,
  turnOf,
  VERDICT_LABELS,
} from "@flux/core";
import type { ReactNode } from "react";
import { formatDateTime, plural, withoutMarks } from "../lib/format.ts";
import { BUTTON_LINK, Button } from "../ui/Button.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Band } from "./Band.tsx";
import { LastSignal } from "./LastSignal.tsx";
import { documentOf, isReading, type Panel } from "./panel.ts";
import { useMarkStep } from "./use-mark-step.ts";

export function ClaudeState({ action, tasks }: { action: Action; tasks: readonly Task[] }) {
  const { working, command, newConversation } = action;
  if (working) {
    const running = tasks.filter(({ key }) => working.taskKeys.includes(key));
    const criteria = running.flatMap((task) => task.criteria);
    const checked = criteria.filter((criterion) => criterion.checked).length;
    return (
      <span className="flex flex-wrap items-center gap-x-3">
        {running.length > 0 && (
          <span className="text-text-muted">
            {checked} de {plural(criteria.length, "critério", "critérios")}
          </span>
        )}
        <LastSignal at={working.lastSeenAt} />
      </span>
    );
  }
  return command ? (
    <CommandLine command={command} newConversation={newConversation ?? false} />
  ) : null;
}

function markableStep({
  markable,
  blockedActions,
}: EpicDetail): Pick<DeployStep, "kind" | "n"> | null {
  if (markable.preparo !== null) return { kind: "preparo", n: markable.preparo };
  if (markable.passo === null || blockedActions["marcar-passo"]) return null;
  return { kind: "passo", n: markable.passo };
}

export function NextStrip({
  detail,
  onOpen,
}: {
  detail: EpicDetail;
  onOpen: (panel: Panel) => void;
}) {
  const { epic, nextActions, choices, blockedActions, tasks, pullRequests } = detail;
  const mark = useMarkStep(epic);
  const turn = turnOf(nextActions);
  const reasonOf = ({ name }: EpicDecision) =>
    name === "foco-da-conferencia" ? undefined : blockedActions[name];
  const decide = ({ name }: EpicDecision) => onOpen({ kind: "decisao", name });

  const main = choices.find(({ place }) => place === "principal");
  const ready = main && reasonOf(main) === undefined ? main : undefined;
  const yours = nextActions.filter(({ actor }) => actor === "voce");
  const claude = nextActions.find(({ actor }) => actor === "claude");
  const headline =
    (ready && yours.find(({ code }) => code === ready.code)) ??
    yours.find((action) => !isReading(action)) ??
    claude ??
    nextActions[0];
  const waiting = yours.filter(({ code }) => code === "responder_pendencia").length;
  const answers = yours.filter(({ code }) => code === "ler_pedido").length;
  const others = choices.filter(({ place }) => place === "secundaria");
  const disabled = [...others, ...(main && !ready ? [main] : [])].filter(
    (choice) => reasonOf(choice) !== undefined,
  );
  const menu = choices.filter(({ place }) => place === "menu");
  const step = markableStep(detail);
  const isMarking =
    !ready && (headline?.code === "fazer_preparo" || headline?.code === "fazer_passo");
  const items = [
    ...(step && !isMarking
      ? [
          {
            label: `Marcar ${step.kind} ${step.n} como feito`,
            onSelect: () => mark.mutate(step),
          },
        ]
      : []),
    ...menu.map((choice) => ({
      label: choice.label,
      blocked: reasonOf(choice),
      onSelect: () => decide(choice),
    })),
  ];
  const troubled = troubledPullRequests(pullRequests)[0]?.pr;

  const primary = (): ReactNode => {
    if (ready) {
      return (
        <Button variant="primary" onClick={() => decide(ready)}>
          {ready.label}
        </Button>
      );
    }
    if (!headline) return null;
    const { code, target, title } = headline;
    if (target?.kind === "pendencia") {
      return (
        <Button
          variant={headline.actor === "voce" ? "primary" : "secondary"}
          onClick={() => onOpen({ kind: "pendencia", key: target.ref })}
        >
          {headline.actor === "voce" ? "Responder" : actionLabel(code)}
        </Button>
      );
    }
    if (target?.kind === "pedido") {
      return (
        <Button variant="primary" onClick={() => onOpen({ kind: "pedido", key: target.ref })}>
          {actionLabel(code)}
        </Button>
      );
    }
    if (code === "decidir_bugs_abertos" || code === "escolher_bugs") {
      return (
        <Button variant="primary" onClick={() => onOpen({ kind: "bugs" })}>
          {code === "escolher_bugs" ? "Escolher bugs" : title}
        </Button>
      );
    }
    if (code === "revisar_comentarios") {
      return (
        <Button variant="primary" onClick={() => onOpen({ kind: "comentarios" })}>
          Revisar comentários
        </Button>
      );
    }
    if (!isMarking || !step) return null;
    return (
      <Button variant="primary" loading={mark.isPending} onClick={() => mark.mutate(step)}>
        {actionLabel(code)}
      </Button>
    );
  };

  return (
    <Band
      turn={turn}
      title={
        headline?.title ??
        (epic.closedAt ? `Encerrado em ${formatDateTime(epic.closedAt)}` : "Nada a fazer")
      }
      controls={
        <>
          {claude && <ClaudeState action={claude} tasks={tasks} />}
          {yours.map((action) => {
            const type = documentOf(action);
            if (!type) return null;
            return (
              <Button key={action.code} onClick={() => onOpen({ kind: "documento", type })}>
                {actionLabel(isReading(action) ? action.code : "ler_plano")}
              </Button>
            );
          })}
          {ready?.name === "voltar-para-execucao" && troubled && (
            <a
              href={troubled.url}
              target="_blank"
              rel="noopener noreferrer"
              className={BUTTON_LINK}
            >
              Abrir o PR
            </a>
          )}
          {[...others, ...(main && !ready ? [main] : [])].map((choice) => (
            <Button
              key={choice.name}
              disabled={reasonOf(choice) !== undefined}
              aria-describedby={reasonOf(choice) ? `motivo-${choice.name}` : undefined}
              onClick={() => decide(choice)}
            >
              {choice.label}
            </Button>
          ))}
          {primary()}
          {items.length > 0 && <Menu label="Outras decisões" items={items} />}
        </>
      }
    >
      {headline && <p className="max-w-prose text-text-muted">{withoutMarks(headline.detail)}</p>}
      {ready?.name === "aprovar-conferencia" && epic.verdict && (
        <p>
          Veredito: <span className="font-semibold">{VERDICT_LABELS[epic.verdict]}</span>
        </p>
      )}
      {waiting > 0 && headline?.code !== "responder_pendencia" && (
        <p>
          <a href="#pendencias" className="font-medium text-accent hover:underline">
            {waiting === 1
              ? "1 pergunta espera sua resposta"
              : `${waiting} perguntas esperam sua resposta`}
          </a>
        </p>
      )}
      {claude?.code === "analisar_comentarios" && headline !== claude && (
        <p className="max-w-prose">
          Com o comando ao lado, o Claude vai {claude.title.toLowerCase().replace(" pr", " PR")}.
        </p>
      )}
      {answers > 0 && (ready || headline?.code !== "ler_pedido") && (
        <p>
          <a href="#pedidos" className="font-medium text-accent hover:underline">
            {plural(answers, "resposta de pedido para ler", "respostas de pedido para ler")}
          </a>
        </p>
      )}
      {disabled.map((choice) => (
        <p key={choice.name} id={`motivo-${choice.name}`} className="max-w-prose text-text-muted">
          {reasonOf(choice)}
        </p>
      ))}
    </Band>
  );
}
