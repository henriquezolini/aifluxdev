import {
  CRITICALITIES,
  CRITICALITY_LABELS,
  type Criticality,
  type Decision,
  DOC_TYPE_LABELS,
  type EpicDetail,
  isBlocking,
  isOpenEpicBug,
  isQueued,
  openBugsByCriticality,
} from "@flux/core";
import { Link } from "react-router";
import { useBugCount } from "../api/bugs.ts";
import { bugsPath } from "../bugs/links.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { iconOfType } from "../documents/type-icons.ts";
import { formatDateTime, plural } from "../lib/format.ts";
import { Badge, CriticalityBadge } from "../ui/Badge.tsx";
import { Key } from "../ui/Key.tsx";
import { Block } from "./Block.tsx";
import { latestOfType, MAIN_DOCUMENTS } from "./documents.ts";
import { taskLink } from "./Progress.tsx";
import type { Panel } from "./panel.ts";

export function Objective({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <Block title="Objetivo">
      <div className="p-4">
        <FormattedText text={text} keepsLines />
      </div>
    </Block>
  );
}

export function MainDocuments({
  detail: { epic, documents },
  onOpen,
}: {
  detail: EpicDetail;
  onOpen: (panel: Panel) => void;
}) {
  const found = MAIN_DOCUMENTS[epic.phase].flatMap((type) => latestOfType(documents, type) ?? []);
  if (found.length === 0) return null;
  return (
    <Block title="Documentos principais">
      <ul className="divide-y divide-border">
        {found.map(({ id, type }) => {
          const Icon = iconOfType(type);
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onOpen({ kind: "documento", type })}
                className="flex w-full items-center gap-2 px-4 py-3 text-left font-medium text-accent -outline-offset-2 hover:bg-surface"
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                {DOC_TYPE_LABELS[type]}
              </button>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

export const countText = (count: Record<Criticality, number>): string =>
  CRITICALITIES.filter((level) => count[level] > 0)
    .map((level) => `${CRITICALITY_LABELS[level]} ${count[level]}`)
    .join(", ");

export function EpicBugs({ detail }: { detail: EpicDetail }) {
  const { companyId, key: epicKey } = detail.epic;
  const open = detail.tasks.filter(isOpenEpicBug);
  const { data: global = 0 } = useBugCount(companyId, { achadoEm: epicKey });
  if (open.length + global === 0) return null;
  return (
    <Block
      title="Bugs do épico"
      summary={countText(openBugsByCriticality(open)) || "Nenhum aberto"}
    >
      <ul className="divide-y divide-border">
        {open.map((bug) => (
          <li key={bug.key} className="space-y-1.5 px-4 py-3">
            <p>
              <Key to={taskLink(bug.key)}>{bug.key}</Key> {bug.title}
            </p>
            <p className="flex flex-wrap gap-2">
              <CriticalityBadge criticality={bug.criticality} />
              {isBlocking(bug) && <Badge>Impede a entrega</Badge>}
              {!isBlocking(bug) && isQueued(bug) && <Badge>Corrigir agora</Badge>}
            </p>
          </li>
        ))}
        {global > 0 && (
          <li className="px-4 py-3">
            <Link
              to={bugsPath(companyId, { achadoEm: epicKey })}
              className="font-medium text-accent hover:underline"
            >
              {plural(global, "bug global achado", "bugs globais achados")} neste épico
            </Link>
          </li>
        )}
      </ul>
    </Block>
  );
}

export function Decisions({ decisions }: { decisions: readonly Decision[] }) {
  if (decisions.length === 0) return null;
  return (
    <Block title="Decisões" summary={decisions.length}>
      <ol className="divide-y divide-border">
        {decisions.map(({ key, text, decidedAt, source, pendencyKey }, index) => (
          <li key={key} className="flex gap-3 px-4 py-3">
            <span aria-hidden className="text-text-muted tabular-nums">
              {index + 1}.
            </span>
            <div className="min-w-0 flex-1">
              <FormattedText text={text} />
              <p className="text-text-muted">
                {formatDateTime(decidedAt)}
                {pendencyKey && `, resposta de ${pendencyKey}`}
                {source === "sessao" && ", registrada pelo Claude"}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Block>
  );
}
