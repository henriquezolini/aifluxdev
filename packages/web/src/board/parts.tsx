import { PR_STATE_LABELS, type PullRequest, type TaskDetail } from "@flux/core";
import { Fragment, type ReactNode } from "react";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-border pt-5">
      <h3 className="text-base font-semibold">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Facts({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
      {items.map(
        ([name, value]) =>
          value && (
            <Fragment key={name}>
              <dt className="text-text-muted">{name}</dt>
              <dd className="min-w-0 wrap-break-word">{value}</dd>
            </Fragment>
          ),
      )}
    </dl>
  );
}

export const SessionId = ({ id }: { id: string }) => (
  <span className="font-mono" title={id}>
    {id.slice(0, 8)}
  </span>
);

export function Commits({ commits }: Pick<TaskDetail, "commits">) {
  return (
    <ul aria-label="Commits" className="space-y-1">
      {commits.map(({ repo, hash, message }) => (
        <li key={`${repo}-${hash}`} className="flex gap-3">
          <span className="shrink-0 font-mono text-text-muted">
            {repo} {hash.slice(0, 7)}
          </span>
          <span className="min-w-0 wrap-break-word">{message}</span>
        </li>
      ))}
    </ul>
  );
}

export function PullRequestLinks({
  pullRequests,
}: {
  pullRequests: readonly Pick<PullRequest, "id" | "url" | "repo" | "number" | "state">[];
}) {
  return (
    <ul>
      {pullRequests.map(({ id, url, repo, number, state }) => (
        <li key={id}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-accent hover:underline"
          >
            {repo}
            {number !== null && ` #${number}`}
          </a>{" "}
          <span className="text-text-muted">{PR_STATE_LABELS[state]}</span>
        </li>
      ))}
    </ul>
  );
}
