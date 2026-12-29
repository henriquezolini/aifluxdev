import {
  type Actor,
  DOC_AUDIENCE_LABELS,
  DOC_TYPE_LABELS,
  type DocumentMeta,
  documentName,
  documentNotes,
  isNewReference,
  PHASE_LABELS,
  viewOf,
} from "@flux/core";
import { Check, Copy, Download, Printer } from "lucide-react";
import { type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import type { ApiError } from "../api/client.ts";
import { useDocumentContent } from "../api/queries.ts";
import { formatDateTime } from "../lib/format.ts";
import { CARD } from "../shell/Page.tsx";
import { Badge } from "../ui/Badge.tsx";
import { BUTTON_LINK, Button } from "../ui/Button.tsx";
import { Select } from "../ui/Field.tsx";
import { Key } from "../ui/Key.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { RelativeTime } from "../ui/RelativeTime.tsx";
import { useCopy } from "../ui/use-copy.ts";
import { ContentsMenu, ContentsSide } from "./Contents.tsx";
import { OtherFile, TextFile } from "./FileView.tsx";
import { LazyRichText } from "./LazyRichText.tsx";
import { Lightbox } from "./Lightbox.tsx";
import { contentUrl, decodedAnchor, matchesAnchor } from "./links.ts";
import { markRead } from "./read-marks.ts";
import { type Reading, ReadingProvider, type Section } from "./reading.ts";

const MAX_FORMATTED_BYTES = 1024 * 1024;
const MIN_SECTIONS = 3;
const NO_SECTIONS: Section[] = [];

export const authorName = (actor: Actor): string =>
  ({ voce: "você", sessao: "Claude", sistema: "importação" })[actor.kind];

function useShownVersion({ versions }: DocumentMeta) {
  const [params, setParams] = useSearchParams();
  const last = versions.at(-1)?.n ?? 1;
  const [opened, setOpened] = useState(last);
  const asked = Number(params.get("v"));
  const shown = versions.some(({ n }) => n === asked) ? asked : opened;
  const show = (version: number) => {
    if (version === last) setOpened(last);
    setParams(
      (current) => {
        if (version === last) current.delete("v");
        else current.set("v", String(version));
        return current;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  return { shown, last, hasArrived: last > opened, show };
}

function VersionNotice({
  shown,
  last,
  hasArrived,
  show,
}: Pick<ReturnType<typeof useShownVersion>, "shown" | "last" | "hasArrived" | "show">) {
  if (shown === last) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-warning-soft px-6 py-3 text-warning print:hidden"
    >
      <p className="font-medium">
        {hasArrived
          ? "Há uma versão mais nova deste documento."
          : `Você está lendo a versão ${shown} de ${last}.`}
      </p>
      <Button size="sm" onClick={() => show(last)}>
        Ler a versão {last}
      </Button>
    </div>
  );
}

const imagesBeside = (
  { type, taskKey }: DocumentMeta,
  documents: readonly DocumentMeta[],
): DocumentMeta[] =>
  documents
    .filter(
      (other) =>
        other.type === type && other.taskKey === taskKey && viewOf(other.extension) === "imagem",
    )
    .toSorted((a, b) => a.title.localeCompare(b.title, "pt-BR", { numeric: true }));

export type ReaderLinks = Pick<
  Reading,
  "epicKey" | "documents" | "keyLink" | "documentLink" | "sectionNote"
>;

export function Reader({
  document,
  links,
  sectionLink,
  intro,
  actions,
  back,
  footer,
}: {
  document: DocumentMeta;
  links: ReaderLinks;
  sectionLink: (anchor: string) => string;
  intro?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
  footer?: ReactNode;
}) {
  const { shown, last, hasArrived, show } = useShownVersion(document);
  const version = document.versions.find(({ n }) => n === shown);
  const written = viewOf(document.extension);
  const isLong = (version?.bytes ?? 0) > MAX_FORMATTED_BYTES;
  const view = written === "markdown" && isLong ? "texto" : written;
  const hasText = view === "markdown" || view === "texto";
  const { data: original, error } = useDocumentContent(hasText ? document : undefined, {
    version: shown,
  });
  const { data: linked } = useDocumentContent(view === "markdown" ? document : undefined, {
    version: shown,
    form: "leitura",
  });
  const text = view === "markdown" ? linked : original;
  const [sections, setSections] = useState(NO_SECTIONS);
  const [enlarged, setEnlarged] = useState<DocumentMeta | null>(null);
  const { isCopied, copy } = useCopy("selecione o texto e copie à mão.");
  const { hash } = useLocation();
  const root = useRef<HTMLElement>(null);

  const goTo = useCallback(
    (wanted: string) => {
      const section = sections.find(({ anchor }) => matchesAnchor(anchor, wanted));
      const target =
        root.current?.querySelector<HTMLElement>(`[id="${CSS.escape(wanted)}"]`) ??
        window.document.getElementById(section?.id ?? "");
      target?.scrollIntoView();
      target?.focus({ preventScroll: true });
    },
    [sections],
  );
  useEffect(() => {
    if (hash && sections.length > 0) goTo(decodedAnchor(hash));
  }, [hash, sections, goTo]);

  const isLoaded = hasText ? text !== undefined : true;
  useEffect(() => {
    if (isLoaded && shown === last && root.current?.offsetParent) markRead(document.id, last);
  }, [isLoaded, shown, last, document.id]);

  const { companyId } = document;
  const reading = useMemo<Reading>(
    () => ({ ...links, companyId, sectionLink, goTo, enlarge: setEnlarged }),
    [links, companyId, sectionLink, goTo],
  );

  const title = documentName(document);
  const { summary, offStandard, origin } = documentNotes(document);
  const hasContents = view === "markdown" && sections.length >= MIN_SECTIONS;
  const url = contentUrl(document, shown);
  const gallery = useMemo(
    () => (written === "imagem" ? imagesBeside(document, links.documents) : []),
    [written, document, links.documents],
  );

  return (
    <ReadingProvider value={reading}>
      <div className="@container">
        <div
          className={
            hasContents
              ? "grid min-w-0 gap-6 @5xl:grid-cols-[minmax(0,1fr)_11rem] print:block"
              : "min-w-0"
          }
        >
          <article
            ref={root}
            aria-label={title}
            className={`${CARD} min-w-0 print:border-0 print:shadow-none`}
          >
            <header className="space-y-3 border-b border-border px-6 py-5 print:px-0">
              {back}
              <div>
                <h2 className="text-xl font-semibold tracking-tight wrap-anywhere">{title}</h2>
                {summary && <p className="mt-1 whitespace-pre-line wrap-break-word">{summary}</p>}
                {intro}
                <p className="mt-1 flex flex-wrap gap-x-4 text-text-muted">
                  {title !== DOC_TYPE_LABELS[document.type] && document.epicKey && (
                    <span>{DOC_TYPE_LABELS[document.type]}</span>
                  )}
                  {document.epicKey && <span>{DOC_AUDIENCE_LABELS[document.type]}</span>}
                  {document.phase && <span>Fase {PHASE_LABELS[document.phase]}</span>}
                  {document.taskKey && (
                    <Key {...links.keyLink(document.taskKey)}>{document.taskKey}</Key>
                  )}
                  {version && (
                    <span title={formatDateTime(version.createdAt)}>
                      Versão {version.n}, por {authorName(version.actor)},{" "}
                      <RelativeTime at={version.createdAt} />
                    </span>
                  )}
                  {origin && <span className="wrap-anywhere">Origem: {origin}</span>}
                  {isNewReference(document) && <Badge>nova</Badge>}
                </p>
                {offStandard && (
                  <details className="mt-1 text-text-muted print:hidden">
                    <summary className="w-fit cursor-pointer hover:text-text">
                      Fora do padrão
                    </summary>
                    <p className="mt-1 wrap-anywhere">{offStandard}</p>
                  </details>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                {document.versions.length > 1 && (
                  <Select
                    aria-label="Versão"
                    className="w-56!"
                    value={shown}
                    onChange={({ target }) => show(Number(target.value))}
                  >
                    {document.versions.toReversed().map(({ n, createdAt }) => (
                      <option key={n} value={n}>
                        Versão {n}, {formatDateTime(createdAt)}
                      </option>
                    ))}
                  </Select>
                )}
                {hasText && (
                  <Button
                    variant={document.type === "pedido-aprovacao" ? "primary" : "secondary"}
                    icon={isCopied ? Check : Copy}
                    disabled={original === undefined}
                    onClick={() => void copy(original ?? "")}
                  >
                    {isCopied ? "Copiado" : "Copiar texto"}
                  </Button>
                )}
                <a href={url} download className={BUTTON_LINK}>
                  <Download aria-hidden className="size-4" />
                  Baixar
                </a>
                {(hasText || view === "imagem") && (
                  <Button icon={Printer} onClick={() => window.print()}>
                    Imprimir
                  </Button>
                )}
                {actions}
              </div>
            </header>
            <VersionNotice shown={shown} last={last} hasArrived={hasArrived} show={show} />
            {hasContents && <ContentsMenu sections={sections} />}
            <div className="px-6 py-6 print:px-0">
              {error && text === undefined ? (
                <EmptyState title={error.message}>
                  <p>Próximo: {(error as ApiError).next}</p>
                </EmptyState>
              ) : !isLoaded ? (
                <Skeleton label="Lendo o documento" lines={8} />
              ) : view === "markdown" ? (
                <Suspense fallback={<Skeleton label="Lendo o documento" lines={8} />}>
                  <LazyRichText text={text ?? ""} onReady={setSections} />
                </Suspense>
              ) : view === "texto" ? (
                <TextFile text={text ?? ""} extension={document.extension} />
              ) : view === "imagem" ? (
                <button
                  type="button"
                  title="Ampliar"
                  onClick={() => setEnlarged(document)}
                  className="mx-auto block cursor-zoom-in overflow-hidden rounded-md border border-border"
                >
                  <img src={url} alt={summary || title} className="max-w-full" />
                </button>
              ) : (
                <OtherFile document={document} version={shown} view={view} />
              )}
            </div>
            {footer && (
              <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-b-lg border-t border-border bg-surface px-6 py-3 text-text-muted print:hidden">
                {footer}
              </footer>
            )}
          </article>
          {hasContents && <ContentsSide sections={sections} />}
        </div>
      </div>
      {enlarged && (
        <Lightbox
          images={gallery.some(({ id }) => id === enlarged.id) ? gallery : [enlarged]}
          shown={enlarged}
          {...(enlarged.id === document.id ? { version: shown } : {})}
          onShow={setEnlarged}
          onClose={() => setEnlarged(null)}
        />
      )}
    </ReadingProvider>
  );
}
