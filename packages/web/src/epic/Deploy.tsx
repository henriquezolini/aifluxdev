import { type DeployStep, type EpicDetail, stepExcerpt } from "@flux/core";
import { useDocumentContent } from "../api/queries.ts";
import { anchorOf } from "../documents/links.ts";
import { cx } from "../lib/class-names.ts";
import { Block } from "./Block.tsx";
import { latestOfType } from "./documents.ts";
import type { Panel } from "./panel.ts";
import { StepMark, StepRow } from "./StepRow.tsx";

export function Deploy({
  detail,
  startsOpen,
  onOpen,
}: {
  detail: EpicDetail;
  startsOpen: boolean;
  onOpen: (panel: Panel) => void;
}) {
  const { steps, documents, markable, blockedActions, nextActions } = detail;
  const { data: script } = useDocumentContent(latestOfType(documents, "roteiro-deploy"));
  if (steps.length === 0) return null;
  const ofKind = (kind: DeployStep["kind"]) =>
    steps.filter((step) => step.kind === kind).toSorted((a, b) => a.n - b.n);
  const [prep, path] = [ofKind("preparo"), ofKind("passo")];
  const command = nextActions.find(({ code }) => code === "conferir_passo")?.command;
  const blocked = blockedActions["marcar-passo"];
  return (
    <Block
      id="subida"
      title="Subida"
      summary={`Passos conferidos: ${path.filter(({ checkedAt }) => checkedAt).length} de ${path.length}`}
      startsOpen={startsOpen}
    >
      {prep.length > 0 && (
        <details open={markable.preparo !== null} className="border-b border-border">
          <summary className="bg-surface px-4 py-2 font-semibold text-text-muted -outline-offset-2">
            Antes de começar: {prep.filter(({ doneAt }) => doneAt).length} de {prep.length}
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {prep.map((step) => (
              <li key={step.n} className="flex min-h-12 items-center gap-3 px-4 py-2">
                <StepMark step={step} />
                <span className={cx("grow", step.doneAt && "text-text-muted")}>{step.title}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <section aria-label="Passos">
        <ol className="divide-y divide-border">
          {path.map((step) => {
            const { n } = step;
            const excerpt = script ? stepExcerpt(script, n) : null;
            const isNext = n === markable.passo;
            return (
              <StepRow
                key={n}
                step={step}
                isNext={isNext}
                blocked={isNext ? blocked : undefined}
                command={command}
                excerpt={excerpt?.body}
                source={
                  excerpt && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpen({
                          kind: "documento",
                          type: "roteiro-deploy",
                          anchor: anchorOf(excerpt.heading),
                        })
                      }
                      className="font-medium text-accent hover:underline"
                    >
                      Ver no roteiro
                    </button>
                  )
                }
              />
            );
          })}
        </ol>
      </section>
    </Block>
  );
}
