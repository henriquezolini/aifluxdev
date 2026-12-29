import type { BranchUsage, RepoUsage, Task } from "@flux/core";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { cx } from "../lib/class-names.ts";
import { plural } from "../lib/format.ts";
import { CopyBranch } from "../ui/CopyBranch.tsx";
import { Key } from "../ui/Key.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { RelativeTime } from "../ui/RelativeTime.tsx";
import { Block } from "./Block.tsx";

const FAR_BEHIND = 50;

function warningsOf(branch: BranchUsage, verifiedInGit: boolean): string[] {
  const isUnborn = branch.commits.length === 0 && !branch.pushed;
  if (!verifiedInGit && !isUnborn) return ["não conferido no git"];
  if (!branch.existsLocally) {
    return [isUnborn ? "ainda sem branch" : "branch não existe mais na máquina"];
  }
  return (branch.behind ?? 0) > FAR_BEHIND ? ["muito atrás da principal"] : [];
}

function BranchRow({
  usage,
  branch,
  tasks,
  linkOf,
}: {
  usage: RepoUsage;
  branch: BranchUsage;
  tasks: readonly Task[];
  linkOf: (taskKey: string) => string;
}) {
  const [isOpen, setOpen] = useState(false);
  const { repo, taskKeys, pr, verifiedInGit, fetchedAt } = usage;
  const warnings = warningsOf(branch, verifiedInGit);
  const facts = [
    plural(branch.commits.length, "commit", "commits"),
    ...(branch.ahead === null || branch.behind === null
      ? []
      : [`${branch.ahead} à frente, ${branch.behind} atrás da ${branch.base}`]),
    ...(branch.existsLocally ? [branch.pushed ? "enviada ao remoto" : "só nesta máquina"] : []),
  ];
  const taskOf = (hash: string) =>
    tasks.find(({ commits }) =>
      commits.some((commit) => commit.repo === repo && hash.startsWith(commit.hash)),
    )?.key;
  return (
    <li data-repo={repo} className="px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 grow space-y-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold">{repo}</span>
            <code className="min-w-0 truncate font-mono" title={branch.branch}>
              {branch.branch}
            </code>
            <CopyBranch branch={branch.branch} />
            {warnings.map((warning) => (
              <span
                key={warning}
                className="inline-flex items-center gap-1 font-medium text-warning"
              >
                <TriangleAlert aria-hidden className="size-4" />
                {warning}
              </span>
            ))}
          </div>
          <p className="text-text-muted">
            {facts.join("; ")}
            {fetchedAt && (
              <>
                {"; último fetch "}
                <RelativeTime at={fetchedAt} />
              </>
            )}
          </p>
          <p className="flex flex-wrap items-center gap-x-3">
            {taskKeys.map((key) => (
              <Key key={key} to={linkOf(key)}>
                {key}
              </Key>
            ))}
            {pr && (
              <a
                href={pr.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent hover:underline"
              >
                PR {pr.number === null ? pr.title : `#${pr.number}`}
              </a>
            )}
          </p>
        </div>
        {branch.commits.length > 0 && (
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => setOpen(!isOpen)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-medium text-text-muted hover:bg-surface-sunken hover:text-text"
          >
            {isOpen ? "Esconder commits" : "Ver commits"}
            <ChevronDown aria-hidden className={cx("size-4", isOpen && "rotate-180")} />
          </button>
        )}
      </div>
      {isOpen && (
        <ul
          aria-label={`Commits de ${repo}`}
          className="mt-2 space-y-1 border-l-2 border-border pl-4"
        >
          {branch.commits.map(({ hash, message }) => {
            const key = taskOf(hash);
            return (
              <li key={hash} className="flex gap-3">
                <code className="font-mono text-text-muted">{hash.slice(0, 7)}</code>
                <span className="min-w-0 grow truncate" title={message}>
                  {message}
                </span>
                {key && <Key to={linkOf(key)}>{key}</Key>}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

export function Repositories({
  reading: { data: usages, isPending },
  tasks,
  linkOf,
  startsOpen,
}: {
  reading: { data: RepoUsage[] | undefined; isPending: boolean };
  tasks: readonly Task[];
  linkOf: (taskKey: string) => string;
  startsOpen: boolean;
}) {
  if (isPending) {
    return (
      <Block title="Repositórios e branches" startsOpen={startsOpen}>
        <div className="p-4">
          <Skeleton label="Lendo o git" lines={2} />
        </div>
      </Block>
    );
  }
  if (!usages || usages.length === 0) return null;
  return (
    <Block
      id="repositorios"
      title="Repositórios e branches"
      summary={usages.map(({ repo }) => repo).join(", ")}
      startsOpen={startsOpen}
    >
      <ul className="divide-y divide-border">
        {usages.flatMap((usage) =>
          usage.branches.map((branch) => (
            <BranchRow
              key={`${usage.repo} ${branch.branch}`}
              usage={usage}
              branch={branch}
              tasks={tasks}
              linkOf={linkOf}
            />
          )),
        )}
      </ul>
    </Block>
  );
}
