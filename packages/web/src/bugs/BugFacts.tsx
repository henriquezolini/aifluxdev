import {
  type Bug,
  type BugPublication,
  bugSituation,
  type DocumentMeta,
  type EpicDetail,
  PR_STATE_LABELS,
  releaseStepsOf,
  SITUATION_LABELS,
  sameGroup,
  type TaskDetail,
} from "@flux/core";
import { FileText } from "lucide-react";
import type { ReactNode } from "react";
import { useRelease } from "../api/bugs.ts";
import { OwnerSignal } from "../board/Card.tsx";
import { onMainText } from "../board/labels.ts";
import { SessionId } from "../board/parts.tsx";
import { foundIn } from "../board/TaskContent.tsx";
import { StepMark } from "../epic/StepRow.tsx";
import { formatDateTime } from "../lib/format.ts";
import { CopyBranch } from "../ui/CopyBranch.tsx";
import { Key } from "../ui/Key.tsx";
import { releasePath } from "./links.ts";

type OpenBug = Bug & TaskDetail;

const HEAD = "px-4 py-2 text-left font-medium text-text-muted";
const CELL = "px-4 py-2.5 align-top";
const none = <span className="text-text-muted">Nenhum</span>;

function Repositories({ bug, place }: { bug: OpenBug; place: BugPublication }) {
  const { targets, commits, status } = bug;
  const { pullRequests } = place;
  const hasStarted = status !== "todo" || commits.length > 0;
  const repos = [...new Set([...targets, ...commits, ...pullRequests].map(({ repo }) => repo))];
  if (repos.length === 0) {
    return <p className="px-4 py-3 text-text-muted">Ainda sem repositório definido.</p>;
  }
  return (
    <table aria-label="Repositórios do bug" className="w-full">
      <thead className="border-b border-border">
        <tr>
          <th scope="col" className={HEAD}>
            Repositório
          </th>
          <th scope="col" className={HEAD}>
            Branch
          </th>
          <th scope="col" className={HEAD}>
            Commits
          </th>
          <th scope="col" className={HEAD}>
            PR
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {repos.map((repo) => {
          const branches = targets.filter((target) => target.repo === repo);
          const own = commits.filter((commit) => commit.repo === repo);
          const prs = pullRequests.filter((pr) => pr.repo === repo);
          return (
            <tr key={repo}>
              <th scope="row" className={`${CELL} text-left font-semibold`}>
                {repo}
              </th>
              <td className={CELL}>
                <ul className="space-y-1">
                  {branches.map(({ branch }) => (
                    <li key={branch} className="flex items-center gap-1">
                      <code className="min-w-0 font-mono break-all">{branch}</code>
                      <CopyBranch branch={branch} className="-my-1.5" />
                      {!hasStarted && <span className="text-text-muted">prevista</span>}
                    </li>
                  ))}
                </ul>
                {branches.length === 0 && none}
              </td>
              <td className={CELL}>
                <ul className="space-y-1">
                  {own.map(({ hash, message }) => (
                    <li key={hash} title={message || undefined}>
                      <code className="font-mono">{hash.slice(0, 8)}</code>
                    </li>
                  ))}
                </ul>
                {own.length === 0 && none}
              </td>
              <td className={CELL}>
                <ul className="space-y-1">
                  {prs.map(({ id, url, number, state }) => (
                    <li key={id} className="whitespace-nowrap">
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-accent hover:underline"
                      >
                        {number === null ? "Abrir PR" : `#${number}`}
                      </a>{" "}
                      <span className="text-text-muted">{PR_STATE_LABELS[state]}</span>
                    </li>
                  ))}
                </ul>
                {prs.length === 0 && none}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Keys({
  bugs,
  detail,
  onOpen,
}: {
  bugs: EpicDetail["tasks"];
  detail: EpicDetail;
  onOpen: (key: string) => void;
}) {
  return (
    <ul>
      {bugs.map((bug) => (
        <li key={bug.key} title={bug.title}>
          <Key onClick={() => onOpen(bug.key)}>{bug.key}</Key>{" "}
          <span className="text-text-muted">
            {SITUATION_LABELS[bugSituation(bug, detail.tasks, detail.pullRequests)]}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function BugFacts({
  bug,
  detail,
  place,
  guide,
  onGuide,
  onOpen,
}: {
  bug: OpenBug;
  detail: EpicDetail;
  place: BugPublication;
  guide: DocumentMeta | null;
  onGuide: () => void;
  onOpen: (key: string) => void;
}) {
  const { epic, tasks, sessions } = detail;
  const { data: release } = useRelease(epic.companyId, place.release?.key ?? null);
  const steps = release ? releaseStepsOf(bug, release.bugs, release.steps) : [];
  const last = steps.at(-1);
  const isLive = place.situation === "concluido";
  const before = tasks.filter(({ key }) => bug.dependsOn.includes(key));
  const after = tasks.filter(({ dependsOn }) => dependsOn.includes(bug.key));
  const mates = tasks.filter((other) => other.key !== bug.key && sameGroup(bug, other));
  const keysOf = (bugs: EpicDetail["tasks"]) =>
    bugs.length > 0 && <Keys bugs={bugs} detail={detail} onOpen={onOpen} />;
  const { registered } = bug;
  const facts: readonly (readonly [name: string, value: ReactNode, isFixed?: boolean])[] = [
    [
      "Roteiro de deploy",
      guide && (
        <button
          type="button"
          onClick={onGuide}
          className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline"
        >
          <FileText aria-hidden className="size-4" />
          Abrir roteiro
        </button>
      ),
      true,
    ],
    [
      "Lote",
      place.release && (
        <Key to={releasePath(epic.companyId, place.release.key)}>{place.release.key}</Key>
      ),
      true,
    ],
    ["Sai depois de", keysOf(before), true],
    ["Sai antes de", keysOf(after)],
    ["Grupo", mates.length > 0 ? keysOf(mates) : bug.group, true],
    ["Reproduzido na principal", onMainText(bug)],
    ["Achado em", foundIn(bug, epic.companyId), true],
    [
      "Com quem",
      bug.status === "doing" && (
        <OwnerSignal
          owner={sessions.find(({ id }) => id === bug.ownerSessionId)}
          agent={bug.agent}
        />
      ),
    ],
    [
      "Registrado",
      registered && (
        <>
          {formatDateTime(registered.at)}
          {registered.sessionId && (
            <>
              , pelo Claude <SessionId id={registered.sessionId} />
            </>
          )}
        </>
      ),
    ],
    [
      "Entregue",
      bug.delivery &&
        `${formatDateTime(bug.delivery.at)}${bug.agent === null ? "" : `, pelo agente ${bug.agent}`}`,
    ],
    ["Publicado em", isLive && last?.doneAt && formatDateTime(last.doneAt)],
    ["Conferido em produção", isLive && last?.checkedAt && formatDateTime(last.checkedAt)],
  ];
  return (
    <section
      aria-label="Publicação"
      className="divide-y divide-border rounded-lg border border-border bg-surface"
    >
      <Repositories bug={bug} place={place} />
      <dl className="grid grid-cols-3 gap-x-4 gap-y-3 px-4 py-3 xl:grid-cols-6">
        {facts
          .filter(([, value, isFixed]) => value || isFixed)
          .map(([name, value]) => (
            <div key={name} className="min-w-0">
              <dt className="text-xs text-text-muted">{name}</dt>
              <dd className="mt-0.5 wrap-break-word">{value || none}</dd>
            </div>
          ))}
      </dl>
      {steps.length > 0 && (
        <ol aria-label="Passos do bug" className="space-y-2 px-4 py-3">
          {steps.map((step) => (
            <li key={`${step.kind}-${step.n}`} className="flex items-center gap-3">
              <StepMark step={step} />
              <span className="min-w-0 grow">
                Passo {step.n}: {step.title}
              </span>
              <span className="text-text-muted">
                {step.checkedAt ? "Conferido" : step.doneAt ? "Feito, falta conferir" : "Por fazer"}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
