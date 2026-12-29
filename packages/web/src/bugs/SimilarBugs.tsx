import { type Bug, isClosedTask, SITUATION_LABELS, type TaskDetail } from "@flux/core";
import { useSimilarBugs } from "../api/bugs.ts";
import { Section } from "../board/parts.tsx";
import { Button } from "../ui/Button.tsx";
import { Key } from "../ui/Key.tsx";

export function SimilarBugs({
  bug,
  companyId,
  onOpen,
  onDuplicate,
}: {
  bug: Bug & TaskDetail;
  companyId: string;
  onOpen: (key: string) => void;
  onDuplicate: (key: string) => void;
}) {
  const { data = [] } = useSimilarBugs(companyId, bug.key, bug.title);
  if (data.length === 0) return null;
  const canDiscard =
    !isClosedTask(bug) &&
    bug.choices.some(({ name, blocked }) => name === "descartar" && blocked === null);
  return (
    <Section title="Bugs parecidos">
      <ul className="divide-y divide-border">
        {data.map(({ key, epicKey, title, situation }) => (
          <li key={key} className="space-y-1 py-3 first:pt-0 last:pb-0">
            <p className="flex items-start gap-3">
              {epicKey === bug.epicKey ? (
                <Key onClick={() => onOpen(key)}>{key}</Key>
              ) : (
                <Key to={`/${companyId}/epicos/${epicKey}?aba=quadro&tarefa=${key}`}>{key}</Key>
              )}
              <span className="min-w-0 grow wrap-break-word">
                {title}
                <span className="block text-text-muted">{SITUATION_LABELS[situation]}</span>
              </span>
            </p>
            {canDiscard && (
              <Button size="sm" variant="quiet" className="-ml-2" onClick={() => onDuplicate(key)}>
                Descartar como duplicata de {key}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
