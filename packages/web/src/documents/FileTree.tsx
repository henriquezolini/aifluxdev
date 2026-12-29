import { type DocumentMeta, type TreeNode, viewOf } from "@flux/core";
import {
  ChevronRight,
  File,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  type LucideIcon,
} from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { cx } from "../lib/class-names.ts";
import { inDocuments } from "./links.ts";
import { UnreadDot } from "./UnreadDot.tsx";

const SHEETS = ["csv", "xls", "xlsx"];
const PROSE = ["md", "txt", "log", "pdf", "doc", "docx"];

function iconOf({ extension }: DocumentMeta): LucideIcon {
  if (SHEETS.includes(extension)) return FileSpreadsheet;
  if (PROSE.includes(extension)) return FileText;
  const view = viewOf(extension);
  if (view === "imagem") return FileImage;
  return view === "texto" ? FileCode : File;
}

const isImported = ({ versions }: DocumentMeta) => versions.at(-1)?.actor.kind === "sistema";

type Row = {
  node: TreeNode;
  level: number;
  position: number;
  siblings: number;
  parent: string | null;
};

const visibleRows = (
  nodes: readonly TreeNode[],
  open: ReadonlySet<string>,
  level = 1,
  parent: string | null = null,
): Row[] =>
  nodes.flatMap((node, index) => [
    { node, level, position: index + 1, siblings: nodes.length, parent },
    ...(node.kind === "pasta" && open.has(node.path)
      ? visibleRows(node.children, open, level + 1, node.path)
      : []),
  ]);

const keyOf = (node: TreeNode): string => (node.kind === "pasta" ? node.path : node.document.id);

const foldersAbove = (level: number): number[] => Array.from({ length: level - 1 }, (_, n) => n);

export function FileTree({
  nodes,
  open,
  onToggle,
  currentId,
}: {
  nodes: readonly TreeNode[];
  open: ReadonlySet<string>;
  onToggle: (path: string) => void;
  currentId: string | undefined;
}) {
  const [active, setActive] = useState<string>();
  const tree = useRef<HTMLDivElement>(null);
  const rows = visibleRows(nodes, open);
  const reachable = [active, currentId].find((key) => rows.some(({ node }) => keyOf(node) === key));
  const tabStop = reachable ?? (rows[0] && keyOf(rows[0].node));

  useEffect(() => {
    const area = tree.current;
    const row = area?.querySelector(`[data-document="${currentId}"]`);
    if (!row || !area) return;
    const [seen, own] = [area.getBoundingClientRect(), row.getBoundingClientRect()];
    if (own.top < seen.top || own.bottom > seen.bottom) {
      area.scrollTop += own.top - seen.top - area.clientHeight / 2;
    }
  }, [currentId]);

  const focusAt = (index: number) =>
    tree.current?.querySelectorAll<HTMLElement>('[role="treeitem"]')[index]?.focus();

  const move = (event: KeyboardEvent<HTMLElement>, { node, parent }: Row, index: number) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const isOpen = node.kind === "pasta" && open.has(node.path);
    const steps: Record<string, () => void> = {
      ArrowDown: () => focusAt(Math.min(index + 1, rows.length - 1)),
      ArrowUp: () => focusAt(Math.max(index - 1, 0)),
      Home: () => focusAt(0),
      End: () => focusAt(rows.length - 1),
      ArrowRight: () => {
        if (isOpen) focusAt(index + 1);
        else if (node.kind === "pasta") onToggle(node.path);
      },
      ArrowLeft: () => {
        if (isOpen) onToggle(node.path);
        else if (parent !== null) focusAt(rows.findIndex((row) => keyOf(row.node) === parent));
      },
      " ": () => event.currentTarget.click(),
    };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    step();
  };

  return (
    <div
      ref={tree}
      role="tree"
      aria-label="Arquivos do épico"
      className="min-h-0 overflow-y-auto px-2 pb-3"
    >
      {rows.map((row, index) => {
        const { node, level, position, siblings } = row;
        const key = keyOf(node);
        const isCurrent = key === currentId;
        const shared = {
          role: "treeitem",
          "aria-level": level,
          "aria-posinset": position,
          "aria-setsize": siblings,
          tabIndex: key === tabStop ? 0 : -1,
          title: node.name,
          onFocus: () => setActive(key),
          onKeyDown: (event: KeyboardEvent<HTMLElement>) => move(event, row, index),
          className: cx(
            "flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-left -outline-offset-2",
            isCurrent ? "bg-accent-soft font-medium text-accent" : "hover:bg-surface-sunken",
          ),
        } as const;
        const guides = foldersAbove(level).map((depth) => (
          <span
            key={depth}
            aria-hidden
            className="ml-1.5 h-7 w-2 shrink-0 border-l border-border"
          />
        ));
        if (node.kind === "pasta") {
          const isOpen = open.has(node.path);
          const Icon = isOpen ? FolderOpen : Folder;
          return (
            <button
              key={key}
              type="button"
              {...shared}
              aria-expanded={isOpen}
              onClick={() => onToggle(node.path)}
            >
              {guides}
              <ChevronRight
                aria-hidden
                className={cx("size-3.5 shrink-0 text-text-muted", isOpen && "rotate-90")}
              />
              <Icon aria-hidden className="size-4 shrink-0 text-text-muted" />
              <span className="min-w-0 grow truncate">{node.name}</span>
              <span className="shrink-0 text-xs text-text-muted tabular-nums">{node.count}</span>
            </button>
          );
        }
        const Icon = iconOf(node.document);
        return (
          <Link
            key={key}
            to={inDocuments(node.document.id)}
            {...shared}
            data-document={node.document.id}
            aria-selected={isCurrent}
            aria-current={isCurrent ? "page" : undefined}
          >
            {guides}
            <span aria-hidden className="w-3.5 shrink-0" />
            <Icon aria-hidden className="size-4 shrink-0 text-text-muted" />
            <span className="min-w-0 grow truncate">{node.name}</span>
            {!isImported(node.document) && <UnreadDot document={node.document} />}
          </Link>
        );
      })}
    </div>
  );
}
