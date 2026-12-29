import {
  branchOf,
  documentIndex,
  type EpicDetail,
  filterIndex,
  foldersOf,
  type MainDocument,
} from "@flux/core";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { cx } from "../lib/class-names.ts";
import { CARD } from "../shell/Page.tsx";
import { Button } from "../ui/Button.tsx";
import { Input } from "../ui/Field.tsx";
import { FileTree } from "./FileTree.tsx";
import { inDocuments } from "./links.ts";
import { SendReferences } from "./SendReferences.tsx";
import { iconOfType } from "./type-icons.ts";
import { UnreadDot } from "./UnreadDot.tsx";

const ROW = "flex min-h-8 items-center gap-2 rounded-md px-2 py-1";

function MainRow({
  item: { type, label, documents },
  currentId,
}: {
  item: MainDocument;
  currentId: string | undefined;
}) {
  const [latest] = documents;
  const Icon = iconOfType(type);
  if (!latest) {
    return (
      <li className={cx(ROW, "text-text-muted")}>
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="grow">{label}</span> <span className="text-xs">não escrito</span>
      </li>
    );
  }
  const isCurrent = documents.some(({ id }) => id === currentId);
  return (
    <li>
      <Link
        to={inDocuments(latest.id)}
        data-document={latest.id}
        aria-current={isCurrent ? "page" : undefined}
        className={cx(
          ROW,
          "-outline-offset-2",
          isCurrent ? "bg-accent-soft text-accent" : "hover:bg-surface-sunken",
        )}
      >
        <Icon aria-hidden className={cx("size-4 shrink-0", !isCurrent && "text-text-muted")} />
        <span className="grow">{label}</span>
        <UnreadDot document={latest} />
      </Link>
    </li>
  );
}

const NONE: ReadonlySet<string> = new Set();

const toggled = (paths: ReadonlySet<string>, path: string): ReadonlySet<string> => {
  const next = new Set(paths);
  if (!next.delete(path)) next.add(path);
  return next;
};

export function DocumentIndex({
  detail: { epic, documents },
  currentId,
}: {
  detail: EpicDetail;
  currentId: string | undefined;
}) {
  const [search, setSearch] = useState("");
  const [isSending, setSending] = useState(false);
  const index = useMemo(() => documentIndex(epic, documents), [epic, documents]);
  const { main, files } = useMemo(() => filterIndex(index, search), [index, search]);
  const isSearching = search.trim() !== "";

  const [open, setOpen] = useState(NONE);
  const [closedInSearch, setClosedInSearch] = useState(NONE);
  const [revealed, setRevealed] = useState<string>();
  if (currentId !== revealed) {
    setRevealed(currentId);
    setOpen(new Set([...open, ...branchOf(index.files, currentId ?? "")]));
  }
  const shownOpen = isSearching
    ? new Set(foldersOf(files).filter((path) => !closedInSearch.has(path)))
    : open;
  const toggle = (path: string) =>
    isSearching ? setClosedInSearch(toggled(closedInSearch, path)) : setOpen(toggled(open, path));

  return (
    <nav
      aria-label="Documentos do épico"
      className={cx(CARD, "flex min-w-0 flex-col @4xl/documents:max-h-dvh")}
    >
      <div className="p-3">
        <Input
          type="search"
          aria-label="Filtrar documentos"
          placeholder="Filtrar documentos"
          value={search}
          onChange={({ target }) => {
            setSearch(target.value);
            setClosedInSearch(NONE);
          }}
        />
      </div>
      {main.length > 0 && (
        <section aria-label="Principais" className="px-2 pb-3">
          <h3 className="px-2 pb-1 font-semibold">Principais</h3>
          <ul>
            {main.map((item) => (
              <MainRow key={item.type} item={item} currentId={currentId} />
            ))}
          </ul>
        </section>
      )}
      {(files.length > 0 || !isSearching) && (
        <section aria-label="Arquivos" className="flex min-h-32 flex-col border-t border-border">
          <div className="flex items-center justify-between gap-2 py-2 pr-2 pl-4">
            <h3 className="font-semibold">Arquivos</h3>
            <Button variant="quiet" size="sm" icon={Plus} onClick={() => setSending(true)}>
              Enviar referência
            </Button>
          </div>
          {files.length > 0 ? (
            <FileTree nodes={files} open={shownOpen} onToggle={toggle} currentId={currentId} />
          ) : (
            <p className="px-4 pb-4 text-text-muted">
              Telas, planilhas ou textos que ajudem o Claude a entender o pedido.
            </p>
          )}
        </section>
      )}
      {isSearching && main.length + files.length === 0 && (
        <p className="px-4 pb-4 text-text-muted">Nenhum documento com esse nome.</p>
      )}
      {isSending && <SendReferences epic={epic} onClose={() => setSending(false)} />}
    </nav>
  );
}
