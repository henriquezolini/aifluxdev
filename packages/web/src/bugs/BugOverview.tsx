import {
  type Bug,
  type DescriptionPart,
  describeBug,
  type EpicDetail,
  type Pendency,
  plainWords,
  type TaskDetail,
} from "@flux/core";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Blockade, Criteria, VerificationNote } from "../board/TaskContent.tsx";
import { FormattedText } from "../documents/FormattedText.tsx";
import { Planning } from "./Planning.tsx";
import { SimilarBugs } from "./SimilarBugs.tsx";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="overflow-hidden rounded-lg border border-border">
      <h3 className="border-b border-border bg-surface px-4 py-2 font-semibold">{title}</h3>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

function Folded({ title, text }: { title: string; text: string }) {
  return (
    <details className="group rounded-lg border border-border">
      <summary className="flex list-none items-center gap-2 rounded-lg px-4 py-2.5 font-semibold -outline-offset-2 hover:bg-surface">
        <ChevronRight
          aria-hidden
          className="size-4 text-text-muted group-open:rotate-90 motion-safe:transition-transform"
        />
        {title}
      </summary>
      <div className="border-t border-border px-4 py-3">
        <FormattedText text={text} />
      </div>
    </details>
  );
}

const withTitle = (parts: readonly DescriptionPart[]) =>
  parts.map(({ title, text }) => ({ title: title ?? "Descrição", text }));

export function BugOverview({
  bug,
  detail,
  held,
  onOpen,
  onAnswer,
  onDuplicate,
}: {
  bug: Bug & TaskDetail;
  detail: EpicDetail;
  held: readonly Pendency[];
  onOpen: (key: string) => void;
  onAnswer: (pendency: Pendency) => void;
  onDuplicate: (key: string) => void;
}) {
  const { companyId } = detail.epic;
  const { main, notes, more } = describeBug(bug.description);
  const criteriaOf = (text: string) =>
    bug.criteria.filter((criterion) => plainWords(criterion.text) === plainWords(text));
  const parts = withTitle(main).map((part) => ({
    ...part,
    criteria: criteriaOf(part.text).map((criterion) =>
      criterion.howToVerify.includes(part.title) ? { ...criterion, howToVerify: "" } : criterion,
    ),
  }));
  const shown = parts.flatMap(({ criteria }) => criteria.map(({ n }) => n));
  const others = bug.criteria.filter(({ n }) => !shown.includes(n));
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="min-w-0 space-y-4">
        {(bug.blockedReason || held.length > 0) && (
          <Part title="Bloqueio">
            <Blockade task={bug} held={held} onAnswer={onAnswer} />
          </Part>
        )}
        {parts.length === 0 && (
          <p className="text-text-muted">Este bug foi registrado sem descrição.</p>
        )}
        {parts.map(({ title, text, criteria }) => (
          <Part key={title} title={title}>
            {criteria.length > 0 ? (
              <Criteria criteria={criteria} refused={bug.refused} />
            ) : (
              <FormattedText text={text} />
            )}
          </Part>
        ))}
        {others.length > 0 && (
          <Part title="Critérios">
            <Criteria criteria={others} refused={bug.refused} />
          </Part>
        )}
        <VerificationNote verification={bug.verification} />
        {notes.length > 0 && (
          <Part title="Anotações do registro">
            <dl className="space-y-3">
              {withTitle(notes).map(({ title, text }) => (
                <div key={`${title} ${text}`}>
                  <dt className="font-medium">{title}</dt>
                  <dd className="text-text-muted">
                    <FormattedText text={text} />
                  </dd>
                </div>
              ))}
            </dl>
          </Part>
        )}
        {bug.deliveryNote && <Folded title="Registro da execução" text={bug.deliveryNote} />}
        {withTitle(more).map(({ title, text }) => (
          <Folded key={title} title={title} text={text} />
        ))}
      </div>
      <div className="min-w-0 space-y-6 *:first:border-t-0 *:first:pt-0">
        <Planning key={bug.key} bug={bug} companyId={companyId} />
        <SimilarBugs bug={bug} companyId={companyId} onOpen={onOpen} onDuplicate={onDuplicate} />
      </div>
    </div>
  );
}
