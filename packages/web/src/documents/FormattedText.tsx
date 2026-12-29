import type { DocumentMeta } from "@flux/core";
import {
  createContext,
  type MouseEvent,
  type ReactNode,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation, useParams } from "react-router";
import { Skeleton } from "../ui/Placeholder.tsx";
import { LazyRichText, loadedRichText, preloadRichText } from "./LazyRichText.tsx";
import { Lightbox } from "./Lightbox.tsx";
import { matchesAnchor } from "./links.ts";
import { PlainText } from "./PlainText.tsx";
import { type Reading, ReadingProvider } from "./reading.ts";

export type TextLinks = Pick<Reading, "epicKey" | "documents" | "keyLink" | "documentLink">;

const NO_LINKS: TextLinks = {
  epicKey: null,
  documents: [],
  keyLink: () => ({}),
  documentLink: () => "",
};
export const TextLinksContext = createContext(NO_LINKS);
const MARKS = /^\s*(?:[-*+#>|]|\d+[.)]\s|```|~~~)|[*`[_~]/m;

export function TextLinksProvider({ links, children }: { links: TextLinks; children: ReactNode }) {
  useEffect(preloadRichText, []);
  return <TextLinksContext value={links}>{children}</TextLinksContext>;
}

function openAside(event: MouseEvent) {
  const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]:not([target])");
  if (!link) return;
  const { origin, pathname, search } = window.location;
  if (link.hash && link.href.startsWith(`${origin}${pathname}${search}#`)) return;
  event.preventDefault();
  event.stopPropagation();
  window.open(link.href, "_blank", "noopener");
}

export function FormattedText({
  text,
  keepsLines = false,
  opensAside = false,
}: {
  text: string;
  keepsLines?: boolean;
  opensAside?: boolean;
}) {
  const { companyId = "" } = useParams();
  const { search } = useLocation();
  const links = useContext(TextLinksContext);
  const root = useRef<HTMLDivElement>(null);
  const [enlarged, setEnlarged] = useState<DocumentMeta | null>(null);
  const [RichText] = useState(() => loadedRichText() ?? LazyRichText);
  const reading = useMemo<Reading>(
    () => ({
      ...links,
      companyId,
      isCompact: true,
      keyLink: (key) => {
        const { onClick, ...link } = links.keyLink(key);
        return onClick && !opensAside ? { ...link, onClick } : link;
      },
      sectionLink: (anchor) => `${search}#${anchor}`,
      sectionNote: () => null,
      goTo: (wanted) => {
        const headings = root.current?.querySelectorAll<HTMLElement>("[data-section]") ?? [];
        const target =
          root.current?.querySelector<HTMLElement>(`[id="${CSS.escape(wanted)}"]`) ??
          [...headings].find(({ dataset }) => matchesAnchor(dataset.title ?? "", wanted));
        target?.scrollIntoView();
        target?.focus({ preventScroll: true });
      },
      enlarge: setEnlarged,
    }),
    [links, companyId, search, opensAside],
  );
  return (
    <ReadingProvider value={reading}>
      <div
        ref={root}
        data-lines={keepsLines || undefined}
        className="min-w-0"
        {...(opensAside ? { onClickCapture: openAside } : {})}
      >
        <Suspense
          fallback={
            MARKS.test(text) ? <Skeleton label="Montando o texto" /> : <PlainText text={text} />
          }
        >
          <RichText text={text} />
        </Suspense>
      </div>
      {enlarged && (
        <Lightbox
          images={[enlarged]}
          shown={enlarged}
          onShow={setEnlarged}
          onClose={() => setEnlarged(null)}
        />
      )}
    </ReadingProvider>
  );
}
