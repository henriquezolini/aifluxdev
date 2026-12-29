import {
  type Action,
  type EpicDetail,
  isWaitingForClaude,
  type ReleaseSummary,
  type Turn,
} from "@flux/core";
import type { ReactNode } from "react";
import { BANDS } from "../epic/Band.tsx";
import { ClaudeState } from "../epic/NextStrip.tsx";
import { cx } from "../lib/class-names.ts";
import { ActorBadge } from "../ui/Badge.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { bugActionLink } from "./links.ts";

function Side({ turn, children }: { turn: Turn; children: ReactNode }) {
  return (
    <div
      data-turn={turn}
      className={cx("flex min-w-0 flex-1 basis-96 items-start gap-3 px-4 py-1.5", BANDS[turn])}
    >
      <span className="flex h-9 shrink-0 items-center">
        <ActorBadge turn={turn} />
      </span>
      <ul className="min-w-0 grow divide-y divide-border">{children}</ul>
    </div>
  );
}

function Line({ action, children }: { action: Action; children: ReactNode }) {
  return (
    <li
      data-code={action.code}
      className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 py-1 first:pt-0 last:pb-0"
    >
      <p className="min-w-0 flex-1 basis-40 truncate" title={action.detail}>
        <span className="font-semibold">{action.title}</span>{" "}
        <span className="text-text-muted">{action.detail}</span>
      </p>
      {children}
    </li>
  );
}

export function BugsStrip({
  detail,
  releases,
  hasPrimary,
}: {
  detail: EpicDetail;
  releases: readonly ReleaseSummary[];
  hasPrimary: boolean;
}) {
  const { epic, nextActions, tasks } = detail;
  const ofRelease = releases.flatMap(({ nextActions: actions }) => actions.slice(0, 1));
  const actions = [...nextActions.filter(({ releaseKey }) => !releaseKey), ...ofRelease];
  const yours = actions.filter(({ actor }) => actor === "voce");
  const claude = actions.filter(({ actor }) => actor === "claude");
  return (
    <section aria-label="Próxima ação" className="flex flex-wrap">
      {yours.length > 0 && (
        <Side turn="voce">
          {yours.map((action, index) => {
            const { to, label } = bugActionLink(epic.companyId, action);
            return (
              <Line
                key={`${action.code} ${action.releaseKey} ${action.target?.ref}`}
                action={action}
              >
                <ButtonLink
                  to={to}
                  size="sm"
                  variant={hasPrimary && index === 0 ? "primary" : "secondary"}
                >
                  {label}
                </ButtonLink>
              </Line>
            );
          })}
        </Side>
      )}
      {claude.length > 0 && (
        <Side turn={isWaitingForClaude(claude) ? "claude_parado" : "claude_trabalhando"}>
          {claude.map((action) => (
            <Line key={`${action.code} ${action.releaseKey}`} action={action}>
              <ClaudeState action={action} tasks={tasks} />
            </Line>
          ))}
        </Side>
      )}
      {actions.length === 0 && (
        <p className="px-4 py-2.5 text-text-muted">
          Nada na fila, em conferência ou para publicar. Escolha na lista o que corrigir agora.
        </p>
      )}
    </section>
  );
}
