import {
  BUG_ORIGIN_LABELS,
  type Bug,
  type DocumentMeta,
  documentTitle,
  type EpicDetail,
  GLOBAL_EPIC_KEY,
  isBlocking,
  type Pendency,
  pullRequestsOf,
  type TaskDetail,
} from "@flux/core";
import { Check, Circle, CircleX, FileText } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useTaskHistory } from "../api/tasks.ts";
import { bugLink } from "../bugs/links.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { inDocuments } from "../documents/links.ts";
import { Author } from "../epic/History.tsx";
import { answerLabel } from "../epic/PendencyDialog.tsx";
import { taskLink } from "../epic/Progress.tsx";
import { formatDateTime } from "../lib/format.ts";
import { Button } from "../ui/Button.tsx";
import { Key } from "../ui/Key.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { OwnerSignal } from "./Card.tsx";
import { onMainText } from "./labels.ts";
import { Commits, Facts, PullRequestLinks, Section, SessionId } from "./parts.tsx";

export function foundIn(
  { foundInEpicKey, foundInTaskKey }: Pick<Bug, "foundInEpicKey" | "foundInTaskKey">,
  companyId: string,
): ReactNode {
  if (!foundInEpicKey) return foundInTaskKey;
  const isGlobal = foundInEpicKey === GLOBAL_EPIC_KEY;
  const link = isGlobal ? `/${companyId}/bugs` : `/${companyId}/epicos/${foundInEpicKey}`;
  const taskPlace = isGlobal ? bugLink : taskLink;
  return (
    <span className="flex gap-2">
      <Key to={link}>{foundInEpicKey}</Key>
      {foundInTaskKey && <Key to={`${link}${taskPlace(foundInTaskKey)}`}>{foundInTaskKey}</Key>}
    </span>
  );
}

export function Criteria({ criteria, refused }: Pick<TaskDetail, "criteria" | "refused">) {
  return (
    <ol className="space-y-4">
      {criteria.map(
        ({ n, text, howToVerify, checked, evidence, checkedBySessionId, checkedAt }) => {
          const isRefused = refused?.criteria.includes(n) && !checked;
          const Icon = checked ? Check : isRefused ? CircleX : Circle;
          return (
            <li key={n} data-criterion={n} className="flex gap-3">
              <Icon
                aria-hidden
                className={`mt-0.5 size-4 shrink-0 ${checked ? "text-success" : isRefused ? "text-danger" : "text-text-muted"}`}
              />
              <div className="min-w-0 space-y-1 wrap-break-word">
                <p className="font-medium">
                  {n}. {text}
                  <span className="sr-only">{checked ? " (marcado)" : " (não marcado)"}</span>
                </p>
                {howToVerify && <p className="text-text-muted">Como verificar: {howToVerify}</p>}
                {isRefused && <p className="text-danger">{refused?.text}</p>}
                {checked && (
                  <>
                    <p>Evidência: {evidence}</p>
                    <p className="text-xs text-text-muted">
                      {checkedBySessionId && (
                        <>
                          Claude <SessionId id={checkedBySessionId} />
                          {checkedAt && ", "}
                        </>
                      )}
                      {checkedAt && formatDateTime(checkedAt)}
                    </p>
                  </>
                )}
              </div>
            </li>
          );
        },
      )}
    </ol>
  );
}

export function VerificationNote({ verification }: Pick<TaskDetail, "verification">) {
  if (!verification) return null;
  return (
    <div className="rounded-md bg-surface p-3">
      <p className="font-medium">
        Conferida por outra conversa
        {verification.sessionId && (
          <span className="font-normal text-text-muted">
            , <SessionId id={verification.sessionId} />, {formatDateTime(verification.at)}
          </span>
        )}
      </p>
      <p className="mt-1 wrap-break-word">{verification.evidence}</p>
    </div>
  );
}

export function Blockade({
  task,
  held,
  onAnswer,
}: {
  task: TaskDetail;
  held: readonly Pendency[];
  onAnswer: (pendency: Pendency) => void;
}) {
  return (
    <div className="space-y-3">
      {task.blockedReason && <p>{task.blockedReason}</p>}
      {held.map((pendency) => (
        <div
          key={pendency.key}
          className="flex items-center gap-4 rounded-md border border-border-strong p-3"
        >
          <div className="min-w-0 grow">
            <p>
              <span className="font-mono text-text-muted">{pendency.key}</span>{" "}
              <span className="font-medium">{pendency.title}</span>
            </p>
            {pendency.whoDecides && (
              <p className="text-text-muted">Quem decide: {pendency.whoDecides}</p>
            )}
          </div>
          <Button onClick={() => onAnswer(pendency)}>{answerLabel(pendency)}</Button>
        </div>
      ))}
      {task.status === "blocked" && held.length === 0 && (
        <p className="text-text-muted">Nada pendente: falta o Claude retomar a tarefa.</p>
      )}
    </div>
  );
}

function Documents({ documents }: { documents: readonly DocumentMeta[] }) {
  return (
    <ul className="space-y-2">
      {documents.map((document) => (
        <li key={document.id}>
          <Link
            to={inDocuments(document.id)}
            className="flex items-center gap-2 font-medium text-accent hover:underline"
          >
            <FileText aria-hidden className="size-4 shrink-0" />
            {documentTitle(document)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TaskHistory({ companyId, taskKey }: { companyId: string; taskKey: string }) {
  const { data, isPending, hasNextPage, isFetchingNextPage, fetchNextPage } = useTaskHistory(
    companyId,
    taskKey,
  );
  if (isPending) return <Skeleton label="Carregando o histórico" />;
  return (
    <>
      <ol aria-label="Eventos da tarefa" className="space-y-3">
        {data?.pages
          .flatMap(({ events }) => events)
          .map(({ id, at, actor, summary }) => (
            <li key={id}>
              <p className="wrap-break-word">{summary}</p>
              <p className="flex flex-wrap gap-x-3 text-text-muted">
                <time dateTime={at}>{formatDateTime(at)}</time>
                <Author actor={actor} />
              </p>
            </li>
          ))}
      </ol>
      {hasNextPage && (
        <Button className="mt-4" loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
          Mostrar mais
        </Button>
      )}
    </>
  );
}

export function TaskContent({
  detail,
  task,
  held,
  onOpen,
  onAnswer,
}: {
  detail: EpicDetail;
  task: TaskDetail;
  held: readonly Pendency[];
  onOpen: (taskKey: string) => void;
  onAnswer: (pendency: Pendency) => void;
}) {
  const { epic, tasks, pullRequests, documents, sessions } = detail;
  const { targets, dependsOn, delivery, refused, status, ownerSessionId } = task;
  const { deliveryNote, commits, verification } = task;
  const prs = pullRequestsOf(task, tasks, pullRequests);
  const own = documents.filter(({ taskKey }) => taskKey === task.key);
  const isLoose = refused !== null && refused.criteria.length === 0;
  return (
    <div className="space-y-6">
      {(isLoose || (status === "discarded" && task.whyHere)) && (
        <p className="rounded-md bg-warning-soft p-3 text-warning wrap-break-word">
          {refused?.text ?? task.whyHere}
        </p>
      )}
      <Facts
        items={[
          [
            "Com quem",
            status === "doing" && (
              <OwnerSignal
                owner={sessions.find(({ id }) => id === ownerSessionId)}
                agent={task.agent}
              />
            ),
          ],
          [
            "Repositório e branch",
            targets.length > 0 && (
              <ul>
                {targets.map(({ repo, branch }) => (
                  <li key={`${repo}-${branch}`} className="font-mono break-all">
                    <span className="font-medium">{repo}</span> {branch}
                  </li>
                ))}
              </ul>
            ),
          ],
          [
            "Depende de",
            dependsOn.length > 0 && (
              <span className="flex flex-wrap gap-x-3">
                {dependsOn.map((key) => (
                  <Key key={key} onClick={() => onOpen(key)}>
                    {key}
                  </Key>
                ))}
              </span>
            ),
          ],
          ["PR", prs.length > 0 && <PullRequestLinks pullRequests={prs} />],
          [
            "Entregue",
            delivery &&
              `Na rodada ${delivery.round}, em ${formatDateTime(delivery.at)}${task.agent === null ? "" : `, pelo agente ${task.agent}`}`,
          ],
          ...(task.type === "bug"
            ? ([
                ["Origem", BUG_ORIGIN_LABELS[task.origin]],
                ["Achado em", foundIn(task, epic.companyId)],
                ["Reproduzido na principal", onMainText(task)],
                [
                  "Impede a entrega",
                  isBlocking(task) ? (
                    <span key="entrega" className="font-semibold text-danger">
                      Sim, a de {epic.key}
                    </span>
                  ) : (
                    "Não"
                  ),
                ],
                ["O que segura", task.waitingOn],
              ] as const)
            : []),
        ]}
      />
      {(task.blockedReason || held.length > 0) && (
        <Section title="Bloqueio">
          <Blockade task={task} held={held} onAnswer={onAnswer} />
        </Section>
      )}
      {task.criteria.length > 0 && (
        <Section title="Critérios">
          <Criteria criteria={task.criteria} refused={task.refused} />
        </Section>
      )}
      {task.description.trim() && (
        <Section title="Descrição">
          <FormattedText text={task.description} />
        </Section>
      )}
      {(deliveryNote || verification || commits.length > 0) && (
        <Section title="Entrega">
          <div className="space-y-4">
            {deliveryNote && <FormattedText text={deliveryNote} keepsLines />}
            {commits.length > 0 && <Commits commits={commits} />}
            <VerificationNote verification={verification} />
          </div>
        </Section>
      )}
      {own.length > 0 && (
        <Section title="Documentos">
          <Documents documents={own} />
        </Section>
      )}
      <Section title="Histórico">
        <TaskHistory companyId={epic.companyId} taskKey={task.key} />
      </Section>
    </div>
  );
}
