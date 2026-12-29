import { DOC_TYPE_LABELS, type DocumentMeta, documentTitle } from "@flux/core";
import { FileText } from "lucide-react";
import { useCallback, useContext, useMemo } from "react";
import { Link, useLocation } from "react-router";
import { TextLinksContext } from "../documents/FormattedText.tsx";
import { Reader, type ReaderLinks } from "../documents/Reader.tsx";
import { cx } from "../lib/class-names.ts";
import { EmptyState } from "../ui/Placeholder.tsx";

export function BugDocuments({
  taskKey,
  documents,
  openId,
  linkOf,
}: {
  taskKey: string;
  documents: readonly DocumentMeta[];
  openId: string | null;
  linkOf: (id: string) => string;
}) {
  const textLinks = useContext(TextLinksContext);
  const links = useMemo<ReaderLinks>(
    () => ({ ...textLinks, sectionNote: () => null }),
    [textLinks],
  );
  const { search } = useLocation();
  const sectionLink = useCallback((anchor: string) => `${search}#${anchor}`, [search]);
  const open = documents.find(({ id }) => id === openId) ?? documents[0];
  if (!open) {
    return (
      <EmptyState title="Nenhum documento neste bug">
        <p>O roteiro de deploy e os anexos aparecem aqui quando o Claude corrigir o bug.</p>
      </EmptyState>
    );
  }
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] print:block">
      <nav aria-label="Documentos do bug" className="lg:sticky lg:top-0 print:hidden">
        <ul className="space-y-1">
          {documents.map((document) => {
            const isOpen = document.id === open.id;
            const title = documentTitle(document);
            const type = DOC_TYPE_LABELS[document.type];
            const notes = [
              title !== type && type,
              document.taskKey !== taskKey && `o mesmo de ${document.taskKey}`,
            ].filter(Boolean);
            return (
              <li key={document.id}>
                <Link
                  to={linkOf(document.id)}
                  replace
                  preventScrollReset
                  aria-current={isOpen ? "page" : undefined}
                  className={cx(
                    "flex gap-2 rounded-md px-3 py-2",
                    isOpen ? "bg-accent-soft text-accent" : "hover:bg-surface",
                  )}
                >
                  <FileText aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0">
                    <span title={title} className="block font-medium wrap-anywhere">
                      {document.type === "anexo" ? title.replace(/^.*\//, "") : title}
                    </span>
                    {notes.length > 0 && (
                      <span className={cx("block text-xs", !isOpen && "text-text-muted")}>
                        {notes.join(", ")}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="min-w-0">
        <Reader key={open.id} document={open} links={links} sectionLink={sectionLink} />
      </div>
    </div>
  );
}
