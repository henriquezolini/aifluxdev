import type { Pendency } from "@flux/core";
import { formatDateTime, plural } from "../lib/format.ts";
import { Button } from "../ui/Button.tsx";
import { Key } from "../ui/Key.tsx";
import { Block } from "./Block.tsx";
import { answerLabel, holdsText } from "./PendencyDialog.tsx";
import type { Panel } from "./panel.ts";

function Group({
  title,
  items,
  onOpen,
}: {
  title: string;
  items: readonly Pendency[];
  onOpen: (panel: Panel) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title}>
      <h3 className="bg-surface px-4 py-2 font-semibold text-text-muted">{title}</h3>
      <ul className="divide-y divide-border border-t border-border">
        {items.map((pendency) => {
          const { key, title: name, whoDecides, recommendation } = pendency;
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 grow basis-80">
                <p className="font-semibold">
                  <Key>{key}</Key> {name}
                </p>
                <p className="text-text-muted">
                  {holdsText(pendency)}
                  {whoDecides && ` Quem decide: ${whoDecides}.`}
                  {recommendation && ` Recomendação: ${recommendation}.`}
                </p>
              </div>
              <Button onClick={() => onOpen({ kind: "pendencia", key })}>
                {answerLabel(pendency)}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Pendencies({
  pendencies,
  onOpen,
}: {
  pendencies: readonly Pendency[];
  onOpen: (panel: Panel) => void;
}) {
  if (pendencies.length === 0) return null;
  const open = pendencies.filter(({ resolvedAt }) => resolvedAt === null);
  const answered = pendencies.filter(({ resolvedAt }) => resolvedAt !== null);
  return (
    <Block
      id="pendencias"
      title="Pendências"
      summary={
        open.length > 0
          ? plural(open.length, "aberta", "abertas")
          : plural(answered.length, "respondida", "respondidas")
      }
      startsOpen={open.length > 0}
    >
      <div className="divide-y divide-border">
        <Group
          title="Decisão sua"
          items={open.filter(({ kind }) => kind !== "dependencia")}
          onOpen={onOpen}
        />
        <Group
          title="Esperando terceiros"
          items={open.filter(({ kind }) => kind === "dependencia")}
          onOpen={onOpen}
        />
        {answered.length > 0 && (
          <details open={open.length === 0}>
            <summary className="px-4 py-3 font-medium text-text-muted -outline-offset-2">
              {plural(answered.length, "respondida", "respondidas")}
            </summary>
            <ul className="divide-y divide-border border-t border-border">
              {answered.map(({ key, title, answer, resolvedAt }) => (
                <li key={key} className="px-4 py-3">
                  <p>
                    <Key>{key}</Key> {title}
                  </p>
                  <p>
                    <span className="font-semibold">{answer}</span>{" "}
                    <span className="text-text-muted">
                      em {resolvedAt && formatDateTime(resolvedAt)}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Block>
  );
}
