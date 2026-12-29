import {
  commentsAwaitingFix,
  commentsToAnalyze,
  commentsToReview,
  PR_CHECKS_LABELS,
  PR_REVIEW_STATE_LABELS,
  PR_STATE_LABELS,
  type PullRequest,
} from "@flux/core";
import { CircleAlert, CircleCheck, CircleDashed, type LucideIcon, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useSyncPullRequests } from "../api/epics.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { cx } from "../lib/class-names.ts";
import { BUTTON_LINK, Button } from "../ui/Button.tsx";
import { Drawer } from "../ui/Overlay.tsx";
import { RelativeTime } from "../ui/RelativeTime.tsx";
import { Block } from "./Block.tsx";

type Tone = "good" | "bad" | "neutral";
const TONES: Record<Tone, { icon: LucideIcon; look: string }> = {
  good: { icon: CircleCheck, look: "text-success" },
  bad: { icon: CircleAlert, look: "text-danger font-medium" },
  neutral: { icon: CircleDashed, look: "text-text-muted" },
};
const CHECKS: Record<PullRequest["checks"], Tone> = {
  passando: "good",
  falhando: "bad",
  pendente: "neutral",
  desconhecido: "neutral",
};
const REVIEWS: Record<PullRequest["reviewState"], Tone> = {
  aprovado: "good",
  mudancas_pedidas: "bad",
  sem_revisao: "neutral",
  desconhecido: "neutral",
};

function Fact({ tone, children }: { tone: Tone; children: string }) {
  const { icon: Icon, look } = TONES[tone];
  return (
    <span className={cx("inline-flex items-center gap-1", look)}>
      <Icon aria-hidden className="size-4" />
      {children}
    </span>
  );
}

function DescriptionDrawer({
  pullRequest: { title, description, url },
  onGitHub,
  onClose,
}: {
  pullRequest: PullRequest;
  onGitHub: string | null;
  onClose: () => void;
}) {
  return (
    <Drawer
      title={title}
      onClose={onClose}
      footer={
        <a href={url} target="_blank" rel="noopener noreferrer" className={BUTTON_LINK}>
          Abrir no GitHub
        </a>
      }
    >
      <div className="space-y-5">
        {onGitHub !== null && (
          <details className="rounded-md bg-warning-soft p-3 text-warning">
            <summary className="font-semibold">
              A descrição no GitHub está diferente desta. Ver a de lá
            </summary>
            <div className="mt-3 rounded-md bg-surface-raised p-4 text-text">
              <FormattedText text={onGitHub || "Vazia."} keepsLines opensAside />
            </div>
          </details>
        )}
        <FormattedText text={description} keepsLines opensAside />
      </div>
    </Drawer>
  );
}

function Row({
  pullRequest,
  position,
  onRead,
}: {
  pullRequest: PullRequest;
  position: number;
  onRead: () => void;
}) {
  const { repo, number, title, state, checks, reviewState, hasConflict, requires, syncedAt, url } =
    pullRequest;
  return (
    <li data-pr={number ?? repo} className="flex gap-3 px-4 py-3">
      <span className="w-4 shrink-0 text-text-muted tabular-nums">{position}.</span>
      <div className="min-w-0 grow space-y-1">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <button
            type="button"
            onClick={onRead}
            className="text-left font-semibold text-accent hover:underline"
          >
            {title}
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-text-muted underline-offset-2 hover:underline"
          >
            {repo}
            {number !== null && ` #${number}`}
          </a>
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <span className="font-medium">{PR_STATE_LABELS[state]}</span>
          {checks !== "desconhecido" && (
            <Fact tone={CHECKS[checks]}>
              {`Verificações: ${PR_CHECKS_LABELS[checks].toLowerCase()}`}
            </Fact>
          )}
          {reviewState !== "desconhecido" && (
            <Fact tone={REVIEWS[reviewState]}>{PR_REVIEW_STATE_LABELS[reviewState]}</Fact>
          )}
          {hasConflict && <Fact tone="bad">Conflito com a principal</Fact>}
        </p>
        <CommentCount pullRequest={pullRequest} />
        <p className="text-text-muted">
          {requires && `Antes do merge: ${requires}. `}
          {syncedAt ? (
            <>
              Lido do GitHub <RelativeTime at={syncedAt} />
            </>
          ) : (
            "Atualizado à mão"
          )}
        </p>
      </div>
    </li>
  );
}

function CommentCount({ pullRequest }: { pullRequest: PullRequest }) {
  const parts = [
    { count: commentsToAnalyze([pullRequest]).length, text: "para o Claude analisar" },
    { count: commentsToReview([pullRequest]).length, text: "para você revisar" },
    { count: commentsAwaitingFix([pullRequest]).length, text: "à espera da correção" },
  ].filter(({ count }) => count > 0);
  if (parts.length === 0) return null;
  return (
    <p className="font-medium">
      Comentários sem resposta: {parts.map(({ count, text }) => `${count} ${text}`).join(", ")}
    </p>
  );
}

export function PullRequests({
  companyId,
  epicKey,
  pullRequests,
  startsOpen,
  onReview,
}: {
  companyId: string;
  epicKey: string;
  pullRequests: readonly PullRequest[];
  startsOpen: boolean;
  onReview?: () => void;
}) {
  const sync = useSyncPullRequests(companyId, epicKey);
  const [reading, setReading] = useState<string | null>(null);
  const synced = useRef(new Set<string>());
  const { mutate } = sync;
  const ids = pullRequests.map(({ id }) => id);
  const missing = ids.filter((id) => !synced.current.has(id)).join(" ");

  useEffect(() => {
    if (!missing) return;
    const fresh = missing.split(" ");
    for (const id of fresh) synced.current.add(id);
    mutate({ ids: fresh, onlyIfStale: true });
  }, [missing, mutate]);

  if (pullRequests.length === 0) return null;
  const shown = pullRequests.find(({ id }) => id === reading);
  const isRefused =
    sync.data !== undefined &&
    [...sync.data.values()].some(
      (reply) =>
        !reply?.read &&
        (sync.variables?.onlyIfStale === false || reply?.pullRequest.syncedAt === null),
    );
  const refresh = () => mutate({ ids, onlyIfStale: false });
  const waiting = commentsToReview(pullRequests).length;
  return (
    <Block
      id="prs"
      title="Pull requests"
      summary={pullRequests.length}
      startsOpen={startsOpen}
      action={
        <>
          {waiting > 0 && onReview && <Button onClick={onReview}>Revisar comentários</Button>}
          <Button icon={RefreshCw} loading={sync.isPending} onClick={refresh}>
            Atualizar
          </Button>
        </>
      }
    >
      {isRefused && (
        <p role="status" className="border-b border-border bg-warning-soft px-4 py-2 text-warning">
          Não deu para ler do GitHub. A conta usada precisa ter acesso ao repositório:{" "}
          <Link to={`/${companyId}/configuracao`} className="font-medium underline">
            escolher a conta em Configuração
          </Link>
          .
        </p>
      )}
      <ol className="divide-y divide-border">
        {pullRequests.map((pullRequest, index) => (
          <Row
            key={pullRequest.id}
            pullRequest={pullRequest}
            position={pullRequest.order ?? index + 1}
            onRead={() => setReading(pullRequest.id)}
          />
        ))}
      </ol>
      {shown && (
        <DescriptionDrawer
          pullRequest={shown}
          onGitHub={sync.data?.get(shown.id)?.onGitHub ?? null}
          onClose={() => setReading(null)}
        />
      )}
    </Block>
  );
}
