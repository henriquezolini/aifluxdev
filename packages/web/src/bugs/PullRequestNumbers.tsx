import type { BugCard } from "@flux/core";
import { PR_STATE_LABELS } from "@flux/core";

export function PullRequestNumbers({ pullRequests }: Pick<BugCard, "pullRequests">) {
  return (
    <span className="flex flex-wrap gap-x-2">
      {pullRequests.map(({ id, repo, number, url, state }) => (
        <a
          key={id}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title={`${repo}, ${PR_STATE_LABELS[state].toLowerCase()}`}
          className="relative font-medium text-accent hover:underline"
        >
          {number === null ? `PR em ${repo}` : `#${number}`}
        </a>
      ))}
    </span>
  );
}
