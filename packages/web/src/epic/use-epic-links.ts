import type { EpicDetail } from "@flux/core";
import { useEffect, useMemo, useRef } from "react";
import type { TextLinks } from "../documents/FormattedText.tsx";
import { inDocuments } from "../documents/links.ts";
import { taskLink } from "./Progress.tsx";
import type { Panel } from "./panel.ts";

const TASK_KEY = /^[TB]-/;

export function useEpicLinks(
  { epic, tasks, pendencies, documents }: EpicDetail,
  onOpen: (panel: Panel) => void,
): TextLinks {
  const opening = useRef(onOpen);
  useEffect(() => {
    opening.current = onOpen;
  });
  return useMemo(
    () => ({
      epicKey: epic.key,
      documents,
      documentLink: ({ id }) => inDocuments(id),
      keyLink: (key) => {
        if (key === "EP-0") return { to: `/${epic.companyId}/bugs`, title: "Bugs globais" };
        if (key.startsWith("EP-")) return { to: `/${epic.companyId}/epicos/${key}` };
        if (TASK_KEY.test(key)) {
          const task = tasks.find((item) => item.key === key);
          return task ? { to: taskLink(key), title: task.title } : {};
        }
        const pendency = pendencies.find((item) => item.key === key);
        if (!pendency) return {};
        const { title, answer, resolvedAt } = pendency;
        return resolvedAt === null
          ? { title, onClick: () => opening.current({ kind: "pendencia", key }) }
          : { title: `${title} ${answer ?? ""}`, to: "?#pendencias" };
      },
    }),
    [epic, tasks, pendencies, documents],
  );
}
