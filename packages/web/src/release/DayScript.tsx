import {
  type DeployStep,
  type DocumentMeta,
  type GuidedStep,
  guideExcerpt,
  type ReleaseDetail,
} from "@flux/core";
import { Link } from "react-router";
import { useDocumentContent } from "../api/queries.ts";
import { bugPlaceLink } from "../bugs/links.ts";
import { anchorOf } from "../documents/links.ts";
import { Block } from "../epic/Block.tsx";
import { StepMark, StepRow } from "../epic/StepRow.tsx";
import { cx } from "../lib/class-names.ts";
import { Key } from "../ui/Key.tsx";

type Placed = { step: DeployStep; place: GuidedStep };

function placedSteps({ steps, script }: ReleaseDetail, kind: DeployStep["kind"]): Placed[] {
  return steps
    .filter((step) => step.kind === kind)
    .toSorted((a, b) => a.n - b.n)
    .flatMap((step) => {
      const place = script.find((item) => item.kind === kind && item.n === step.n);
      return place ? [{ step, place }] : [];
    });
}

function byRepository(path: readonly Placed[]): { repo: string; steps: Placed[] }[] {
  const runs: { repo: string; steps: Placed[] }[] = [];
  for (const item of path) {
    const current = runs.at(-1);
    if (current?.repo === item.place.repo) current.steps.push(item);
    else runs.push({ repo: item.place.repo, steps: [item] });
  }
  return runs;
}

function GuidedRow({
  item: { step, place },
  detail,
  guide,
  onOpen,
}: {
  item: Placed;
  detail: ReleaseDetail;
  guide: DocumentMeta | undefined;
  onOpen: (key: string) => void;
}) {
  const { bugs, markable, blockedStep, nextActions } = detail;
  const { data: text } = useDocumentContent(guide);
  const excerpt = text
    ? guideExcerpt(text, { title: step.title, part: place.part, parts: place.parts })
    : null;
  const isNext = step.n === markable.passo;
  const owner = bugs.find(({ key }) => key === step.taskKey);
  const link =
    guide?.taskKey && bugPlaceLink({ bug: guide.taskKey, aba: "documentos", documento: guide.id });
  return (
    <StepRow
      step={step}
      isNext={isNext}
      blocked={isNext ? blockedStep : null}
      command={nextActions.find(({ code }) => code === "conferir_passo")?.command}
      owner={
        owner && (
          <p className="flex gap-2 text-text-muted">
            <Key onClick={() => onOpen(owner.key)}>{owner.key}</Key>
            <span className="truncate">{owner.title}</span>
          </p>
        )
      }
      excerpt={excerpt?.body}
      source={
        link && (
          <Link
            to={excerpt ? `${link}#${anchorOf(excerpt.heading)}` : link}
            className="font-medium text-accent hover:underline"
          >
            Abrir roteiro completo do {guide.taskKey}
          </Link>
        )
      }
    />
  );
}

export function DayScript({
  detail,
  onOpen,
}: {
  detail: ReleaseDetail;
  onOpen: (key: string) => void;
}) {
  const { guides, markable } = detail;
  const prep = placedSteps(detail, "preparo");
  const path = placedSteps(detail, "passo");
  return (
    <Block
      id="roteiro"
      title="Roteiro do dia"
      summary={
        path.length > 0 &&
        `Passos conferidos: ${path.filter(({ step }) => step.checkedAt).length} de ${path.length}`
      }
    >
      {path.length === 0 && (
        <p className="p-4 text-text-muted">
          O Claude monta o roteiro ao publicar o lote, com os passos do roteiro de cada bug.
        </p>
      )}
      {prep.length > 0 && (
        <details open={markable.preparo !== null} className="border-b border-border">
          <summary className="bg-surface px-4 py-2 font-semibold text-text-muted -outline-offset-2">
            Antes de começar: {prep.filter(({ step }) => step.doneAt).length} de {prep.length}
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {prep.map(({ step }) => (
              <li key={step.n} className="flex min-h-12 items-center gap-3 px-4 py-2">
                <StepMark step={step} />
                <span className={cx("grow", step.doneAt && "text-text-muted")}>{step.title}</span>
                {step.taskKey && <Key>{step.taskKey}</Key>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {byRepository(path).map(({ repo, steps }) => (
        <section key={steps[0]?.step.n} aria-label={`Passos em ${repo || "outro lugar"}`}>
          <h3 className="border-b border-border bg-surface px-4 py-2 font-semibold text-text-muted">
            {repo || "Sem repositório"}
          </h3>
          <ol className="divide-y divide-border border-b border-border last:border-b-0">
            {steps.map((item) => (
              <GuidedRow
                key={item.step.n}
                item={item}
                detail={detail}
                guide={guides.find(({ id }) => id === item.place.documentId)}
                onOpen={onOpen}
              />
            ))}
          </ol>
        </section>
      ))}
    </Block>
  );
}
