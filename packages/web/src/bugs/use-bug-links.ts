import { type EpicDetail, GLOBAL_EPIC_KEY } from "@flux/core";
import { useMemo } from "react";
import type { TextLinks } from "../documents/FormattedText.tsx";
import { type BugPlace, bugDocumentLink, bugPlaceLink, bugsPath } from "./links.ts";

const NO_DOCUMENTS: EpicDetail["documents"] = [];

export function useBugLinks(
  companyId: string,
  detail: EpicDetail | undefined,
  {
    epicKey = GLOBAL_EPIC_KEY,
    kept = null,
  }: { epicKey?: string | null; kept?: URLSearchParams | null } = {},
): TextLinks {
  const documents = detail?.documents ?? NO_DOCUMENTS;
  const tasks = detail?.tasks;
  return useMemo(() => {
    const linkTo = (place: BugPlace) =>
      kept ? bugPlaceLink(place, kept) : `${bugsPath(companyId)}${bugPlaceLink(place)}`;
    return {
      epicKey,
      documents,
      documentLink: ({ id, taskKey }) =>
        taskKey && tasks?.some(({ key }) => key === taskKey)
          ? linkTo({ bug: taskKey, aba: "documentos", documento: id })
          : bugDocumentLink(companyId, id),
      keyLink: (key) => {
        if (key === GLOBAL_EPIC_KEY) return { to: bugsPath(companyId), title: "Bugs globais" };
        if (key.startsWith("EP-")) return { to: `/${companyId}/epicos/${key}` };
        const bug = tasks?.find((task) => task.key === key);
        return bug ? { to: linkTo({ bug: key }), title: bug.title } : {};
      },
    };
  }, [companyId, epicKey, kept, documents, tasks]);
}
