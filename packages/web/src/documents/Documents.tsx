import {
  type DeployStep,
  type DocumentMeta,
  type EpicDetail,
  mainDocuments,
  openingDocument,
  stepNumberOf,
} from "@flux/core";
import { ArrowLeft, Check, CheckCheck, Circle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router";
import type { Panel } from "../epic/panel.ts";
import { useEpicLinks } from "../epic/use-epic-links.ts";
import { cx } from "../lib/class-names.ts";
import { Badge } from "../ui/Badge.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { EmptyState } from "../ui/Placeholder.tsx";
import { DocumentIndex } from "./DocumentIndex.tsx";
import { inDocuments } from "./links.ts";
import { Reader, type ReaderLinks } from "./Reader.tsx";
import { ReferenceActions } from "./ReferenceActions.tsx";

function StepState({ step: { doneAt, checkedAt } }: { step: DeployStep }) {
  const [icon, text] = checkedAt
    ? [CheckCheck, "Conferido"]
    : doneAt
      ? [Check, "Feito, falta o Claude conferir"]
      : [Circle, "Por fazer"];
  return (
    <span data-step-state className="ml-3 inline-flex align-middle tracking-normal">
      <Badge icon={icon}>{text}</Badge>
    </span>
  );
}

function useReaderLinks(
  detail: EpicDetail,
  document: DocumentMeta | undefined,
  onOpen: (panel: Panel) => void,
): ReaderLinks {
  const { epic, steps } = detail;
  const links = useEpicLinks(detail, onOpen);
  const followsSteps =
    epic.phase === "subir" && document?.type === "roteiro-deploy" && document.taskKey === null;
  return useMemo(
    () => ({
      ...links,
      sectionNote: (heading) => {
        if (!followsSteps) return null;
        const n = stepNumberOf(heading);
        const step = steps.find((item) => item.kind === "passo" && item.n === n);
        return step ? <StepState step={step} /> : null;
      },
    }),
    [links, steps, followsSteps],
  );
}

function Rounds({
  detail: { epic, documents },
  currentId,
}: {
  detail: EpicDetail;
  currentId: string;
}) {
  const rounds =
    mainDocuments(epic, documents).find(({ type }) => type === "conferencia")?.documents ?? [];
  if (rounds.length < 2 || !rounds.some(({ id }) => id === currentId)) return null;
  return (
    <ul aria-label="Rodadas da conferência" className="my-3 flex flex-wrap gap-2 print:hidden">
      {rounds.map(({ id, round }) => (
        <li key={id}>
          <Link
            to={inDocuments(id)}
            aria-current={id === currentId ? "page" : undefined}
            className={cx(
              "block rounded-md px-3 py-1 font-medium",
              id === currentId
                ? "bg-accent-soft text-accent"
                : "text-text-muted hover:bg-surface-sunken hover:text-text",
            )}
          >
            Rodada {round ?? 1}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Documents({
  detail,
  onOpen,
}: {
  detail: EpicDetail;
  onOpen: (panel: Panel) => void;
}) {
  const { epic, documents } = detail;
  const [params, setParams] = useSearchParams();
  const asked = params.get("documento");
  const document =
    asked === null ? openingDocument(epic, documents) : documents.find(({ id }) => id === asked);
  const links = useReaderLinks(detail, document, onOpen);
  const id = document?.id ?? "";
  const sectionLink = useCallback((anchor: string) => `${inDocuments(id)}#${anchor}`, [id]);

  const top = useRef<HTMLDivElement>(null);
  const shownId = useRef(id);
  useEffect(() => {
    if (shownId.current === id) return;
    shownId.current = id;
    const start = top.current?.getBoundingClientRect().top ?? 0;
    if (start < 0) window.scrollBy(0, start);
  }, [id]);

  const close = () => setParams({ aba: "documentos" }, { replace: true });

  return (
    <div className="@container/documents pt-6">
      <div
        ref={top}
        className="grid items-start gap-6 @4xl/documents:grid-cols-[18rem_minmax(0,1fr)] print:block"
      >
        <div
          className={cx(
            "@4xl/documents:sticky @4xl/documents:top-0 print:hidden",
            asked !== null && "hidden @4xl/documents:block",
          )}
        >
          <DocumentIndex detail={detail} currentId={document?.id} />
        </div>
        <div className={cx("min-w-0", asked === null && "hidden @4xl/documents:block print:block")}>
          {document ? (
            <Reader
              key={document.id}
              document={document}
              links={links}
              sectionLink={sectionLink}
              back={
                <Link
                  to="?aba=documentos"
                  className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline @4xl/documents:hidden print:hidden"
                >
                  <ArrowLeft aria-hidden className="size-4" />
                  Todos os documentos
                </Link>
              }
              intro={
                document.type === "conferencia" && (
                  <Rounds detail={detail} currentId={document.id} />
                )
              }
              actions={
                document.type === "referencia" && (
                  <ReferenceActions reference={document} onRemoved={close} />
                )
              }
              footer={
                document.type !== "referencia" && (
                  <>
                    <p>Para mudar este documento, peça no Claude Code.</p>
                    <CommandLine command={`/flux:mudar ${epic.key}`} />
                  </>
                )
              }
            />
          ) : asked === null ? (
            <EmptyState title="Nada escrito ainda">
              <p>O Claude grava aqui o que produz em cada fase.</p>
            </EmptyState>
          ) : (
            <EmptyState title="Documento não encontrado">
              <p>
                {epic.key} não tem este documento, ou ele foi removido.{" "}
                <Link to="?aba=documentos" className="font-medium text-accent hover:underline">
                  Ver todos
                </Link>
              </p>
            </EmptyState>
          )}
        </div>
      </div>
    </div>
  );
}
