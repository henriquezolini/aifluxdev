import {
  BUG_NUMBERS,
  type BugCard,
  type EpicDetail,
  publicationPlan,
  RELEASE_STATUS_LABELS,
  type ReleaseSummary,
  SITUATION_LABELS,
} from "@flux/core";
import { CircleAlert, PackagePlus } from "lucide-react";
import { useState } from "react";
import { useBugs } from "../api/bugs.ts";
import { useRecentlyChanged } from "../api/live.tsx";
import { cx } from "../lib/class-names.ts";
import { formatDay, plural } from "../lib/format.ts";
import { CARD } from "../shell/Page.tsx";
import { Badge, CriticalityBadge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Key } from "../ui/Key.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { releasePath } from "./links.ts";
import { NewReleaseDialog } from "./NewReleaseDialog.tsx";

function ReadyBug({
  bug,
  isSelected,
  onSelect,
  onOpen,
}: {
  bug: BugCard;
  isSelected: boolean;
  onSelect: (key: string, isSelected: boolean) => void;
  onOpen: (key: string) => void;
}) {
  const { key, title, criticality, priority, dependsOn, group, situation } = bug;
  const isChanged = useRecentlyChanged(key);
  const notes = [
    dependsOn.length > 0 && `Sai depois de ${dependsOn.join(", ")}`,
    group && `Sai junto com o grupo ${group}`,
    situation !== "pronto_para_pr" && SITUATION_LABELS[situation],
    priority !== null && `Prioridade ${priority}`,
  ].filter(Boolean);
  return (
    <li
      data-bug={key}
      className={cx(
        "flex items-center gap-3 px-4 py-2.5",
        isSelected && "bg-accent-soft",
        isChanged && "motion-safe:animate-changed motion-reduce:bg-accent-soft",
      )}
    >
      <input
        type="checkbox"
        aria-label={`Selecionar ${key}`}
        checked={isSelected}
        onChange={({ target }) => onSelect(key, target.checked)}
        className="size-4 shrink-0 accent-accent"
      />
      <div className="min-w-0 grow">
        <p className="flex gap-2">
          <Key onClick={() => onOpen(key)}>{key}</Key>
          <span className="truncate font-medium" title={title}>
            {title}
          </span>
        </p>
        {notes.length > 0 && <p className="text-text-muted">{notes.join(". ")}</p>}
      </div>
      <CriticalityBadge criticality={criticality} />
    </li>
  );
}

function Releases({
  releases,
  companyId,
}: {
  releases: readonly ReleaseSummary[];
  companyId: string;
}) {
  const open = releases.filter(({ closedAt }) => closedAt === null).toReversed();
  const closed = releases.filter(({ closedAt }) => closedAt !== null).toReversed();
  return (
    <section aria-label="Lotes" className={cx(CARD, "divide-y divide-border")}>
      <h2 className="px-4 py-3 text-base font-semibold">Lotes</h2>
      {open.length === 0 && <p className="px-4 py-3 text-text-muted">Nenhum lote aberto.</p>}
      {open.length > 0 && (
        <ul aria-label="Lotes abertos" className="divide-y divide-border">
          {open.map(({ key, title, taskKeys, status, nextActions: [next] }) => (
            <li key={key} data-release={key} className="space-y-1 px-4 py-3">
              <p className="flex items-center gap-2">
                <Key to={releasePath(companyId, key)}>{key}</Key>
                <span className="min-w-0 grow truncate font-medium">{title}</span>
                <Badge>{RELEASE_STATUS_LABELS[status]}</Badge>
              </p>
              <p className="text-text-muted">
                {plural(taskKeys.length, "bug", "bugs")}
                {next && `. ${next.title}`}
              </p>
            </li>
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <details>
          <summary className="px-4 py-3 font-semibold text-text-muted -outline-offset-2">
            Encerrados: {closed.length}
          </summary>
          <ul className="space-y-2 px-4 pb-4">
            {closed.map(({ key, title, closedAt }) => (
              <li key={key} className="flex gap-2">
                <Key to={releasePath(companyId, key)}>{key}</Key>
                <span className="min-w-0 grow truncate">{title}</span>
                <span className="text-text-muted">{closedAt && formatDay(closedAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function PublishView({
  detail,
  releases,
  onOpen,
}: {
  detail: EpicDetail;
  releases: readonly ReleaseSummary[];
  onOpen: (key: string) => void;
}) {
  const { companyId } = detail.epic;
  const { data } = useBugs(companyId, BUG_NUMBERS.prontos.filter);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [isCreating, setCreating] = useState(false);
  const bugs = data?.bugs ?? [];
  const plan = publicationPlan(bugs);
  const selected = bugs.filter(({ key }) => chosen.has(key)).map(({ key }) => key);
  const hasAll = selected.length === bugs.length;
  const select = (key: string, isSelected: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (isSelected) next.add(key);
      else next.delete(key);
      return next;
    });

  if (!data) return <Skeleton label="Carregando o que dá para publicar" lines={6} />;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">
        {bugs.length === 0 ? (
          <EmptyState title="Nenhum bug pronto para publicar">
            <p>O bug aparece aqui depois que você aprova a conferência dele.</p>
          </EmptyState>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1 basis-60">
                <h2 className="text-base font-semibold">
                  {plural(bugs.length, "bug pronto", "bugs prontos")} para publicar
                </h2>
                <p className="text-text-muted">
                  Na ordem de publicação: quem depende de outro vem depois dele.
                </p>
              </div>
              <Button
                variant="quiet"
                onClick={() => setChosen(new Set(hasAll ? [] : bugs.map(({ key }) => key)))}
              >
                {hasAll ? "Desmarcar todos" : "Selecionar todos"}
              </Button>
              <Button
                variant="primary"
                icon={PackagePlus}
                disabled={selected.length === 0}
                title={selected.length === 0 ? "Selecione ao menos um bug" : undefined}
                onClick={() => setCreating(true)}
              >
                Montar lote de publicação{selected.length > 0 && ` (${selected.length})`}
              </Button>
            </div>
            {plan.ok ? (
              <ol aria-label="Ordem de publicação" className="space-y-4">
                {plan.value.map(({ repo, bugs: run }) => (
                  <li key={run[0]?.key} className={CARD}>
                    <h3 className="border-b border-border px-4 py-2 font-semibold text-text-muted">
                      {repo || "Sem repositório"}
                    </h3>
                    <ul className="divide-y divide-border">
                      {run.map((bug) => (
                        <ReadyBug
                          key={bug.key}
                          bug={bug}
                          isSelected={chosen.has(bug.key)}
                          onSelect={select}
                          onOpen={onOpen}
                        />
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            ) : (
              <div role="alert" className="flex gap-2 rounded-lg bg-danger-soft p-4 text-danger">
                <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-semibold">{plan.message}</p>
                  <p>Próximo: {plan.next}</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <Releases releases={releases} companyId={companyId} />
      {isCreating && (
        <NewReleaseDialog
          detail={detail}
          releases={releases}
          taskKeys={selected}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
