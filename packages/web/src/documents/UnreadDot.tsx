import type { DocumentMeta } from "@flux/core";
import { isUnread, useReadMarks } from "./read-marks.ts";

export function UnreadDot({ document }: { document: DocumentMeta }) {
  if (!isUnread(document, useReadMarks())) return null;
  return (
    <span data-unread className="size-2 shrink-0 rounded-full bg-accent" title="Não lido">
      <span className="sr-only">Não lido</span>
    </span>
  );
}
