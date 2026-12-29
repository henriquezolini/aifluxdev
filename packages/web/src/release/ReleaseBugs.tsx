import type { ReleaseBug, ReleaseDetail, Task } from "@flux/core";
import { useCommand } from "../api/epics.ts";
import { useRecentlyChanged } from "../api/live.tsx";
import { Block } from "../epic/Block.tsx";
import { cx } from "../lib/class-names.ts";
import { SituationBadge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Key } from "../ui/Key.tsx";
import { showToast } from "../ui/toast-store.ts";

function Row({
  bug,
  progress: { checked, total, situation, removal },
  position,
  release,
  onOpen,
}: {
  bug: Task;
  progress: ReleaseBug;
  position: number;
  release: ReleaseDetail["release"];
  onOpen: (key: string) => void;
}) {
  const { key, title, targets } = bug;
  const isChanged = useRecentlyChanged(key);
  const command = useCommand(release.companyId);
  const remove = () =>
    command.mutate(
      { path: `/lotes/${release.key}/retirar`, body: { taskKeys: [key] } },
      {
        onSuccess: () =>
          showToast({ kind: "success", message: `${key} saiu do lote ${release.key}` }),
      },
    );
  return (
    <li
      data-bug={key}
      className={cx(
        "flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3",
        isChanged && "motion-safe:animate-changed motion-reduce:bg-accent-soft",
      )}
    >
      <span className="w-4 shrink-0 text-text-muted tabular-nums">{position}.</span>
      <div className="min-w-0 grow basis-64">
        <p className="flex gap-2">
          <Key onClick={() => onOpen(key)}>{key}</Key>
          <span className="truncate font-medium" title={title}>
            {title}
          </span>
        </p>
        <p className="text-text-muted">{targets.map(({ repo }) => repo).join(", ")}</p>
      </div>
      {total > 0 && (
        <span className="text-text-muted tabular-nums">
          {checked} de {total}
          <span className="sr-only"> passos conferidos</span>
        </span>
      )}
      <SituationBadge situation={situation} />
      {removal && (
        <Button
          size="sm"
          variant="quiet"
          disabled={removal.blocked !== null}
          title={removal.blocked ?? undefined}
          loading={command.isPending}
          aria-label={`Retirar ${key} do lote`}
          onClick={remove}
        >
          Retirar do lote
        </Button>
      )}
    </li>
  );
}

export function ReleaseBugs({
  detail: { release, bugs, progress },
  onOpen,
}: {
  detail: ReleaseDetail;
  onOpen: (key: string) => void;
}) {
  return (
    <Block title="Bugs do lote" summary={bugs.length}>
      <ol className="divide-y divide-border">
        {progress.map((item, index) => {
          const bug = bugs.find(({ key }) => key === item.key);
          return (
            bug && (
              <Row
                key={item.key}
                bug={bug}
                progress={item}
                position={index + 1}
                release={release}
                onOpen={onOpen}
              />
            )
          );
        })}
      </ol>
    </Block>
  );
}
