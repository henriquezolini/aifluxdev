import {
  BUG_CATEGORY_LABELS,
  type DiscardProposal,
  isStaleDiscard,
  PROPOSAL_OUTCOME_LABELS,
  type TaskSummary,
} from "@flux/core";
import { useId } from "react";
import { Link } from "react-router";
import { bugLink, bugsPath } from "../bugs/links.ts";
import { CriticalityBadge } from "../ui/Badge.tsx";
import { Key } from "../ui/Key.tsx";

export function DiscardRow({
  proposal,
  bug,
  companyId,
  isChecked,
  onToggle,
}: {
  proposal: DiscardProposal;
  bug: TaskSummary | undefined;
  companyId: string;
  isChecked: boolean;
  onToggle: () => void;
}) {
  const id = useId();
  const { bugKey, title, reason, outcome } = proposal;
  const isOpen = outcome === null;
  const isStale = isOpen && isStaleDiscard(proposal, bug);
  const name = (
    <>
      <Key>{bugKey}</Key> {title}
    </>
  );
  return (
    <li data-proposal={bugKey} className="flex gap-3 px-4 py-3">
      {isOpen && (
        <input
          id={id}
          type="checkbox"
          checked={isChecked && !isStale}
          disabled={isStale}
          onChange={onToggle}
          className="mt-0.5 size-4 shrink-0 accent-accent"
        />
      )}
      <div className="min-w-0 grow space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {isOpen ? (
            <label htmlFor={id} className="font-semibold">
              {name}
            </label>
          ) : (
            <p className="font-semibold">{name}</p>
          )}
          {bug && <CriticalityBadge criticality={bug.criticality} />}
          {bug?.type === "bug" && bug.category === "seguranca" && (
            <span className="font-medium text-danger">{BUG_CATEGORY_LABELS.seguranca}</span>
          )}
          <Link
            to={`${bugsPath(companyId)}${bugLink(bugKey)}`}
            target="_blank"
            aria-label={`Abrir ${bugKey} em outra aba`}
            className="ml-auto text-accent hover:underline"
          >
            Abrir {bugKey}
          </Link>
        </div>
        <p className="whitespace-pre-line">{reason}</p>
        {outcome !== null && (
          <p className="font-medium text-text-muted">{PROPOSAL_OUTCOME_LABELS[outcome]}.</p>
        )}
        {isStale && (
          <p className="text-warning">
            Este bug mudou depois da resposta, e a proposta não vale mais.
          </p>
        )}
      </div>
    </li>
  );
}
