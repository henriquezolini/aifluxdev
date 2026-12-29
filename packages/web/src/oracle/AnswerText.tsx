import { GLOBAL_EPIC_KEY } from "@flux/core";
import { memo, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { bugLink } from "../bugs/links.ts";
import { useCurrentSection } from "../documents/Contents.tsx";
import { LazyRichText, loadedRichText } from "../documents/LazyRichText.tsx";
import { decodedAnchor, matchesAnchor } from "../documents/links.ts";
import { type Reading, ReadingProvider, type Section } from "../documents/reading.ts";
import { cx } from "../lib/class-names.ts";
import { Skeleton } from "../ui/Placeholder.tsx";

const MIN_SECTIONS = 3;
const TOP_LEVEL = 3;

const scrollTo = (id: string) => {
  const target = document.getElementById(id);
  target?.scrollIntoView();
  target?.focus({ preventScroll: true });
};

function AnswerContents({ sections }: { sections: readonly Section[] }) {
  const current = useCurrentSection(sections);
  return (
    <nav
      aria-label="Seções da resposta"
      className="sticky top-0 hidden max-h-dvh self-start overflow-y-auto py-6 xl:block"
    >
      <p className="mb-2 font-semibold">Nesta resposta</p>
      <ul className="space-y-0.5 border-l border-border">
        {sections.map(({ id, anchor, text }) => (
          <li key={id}>
            <Link
              to={`#${anchor}`}
              replace
              aria-current={id === current ? "location" : undefined}
              onClick={() => scrollTo(id)}
              className={cx(
                "-ml-px block border-l-2 py-1 pr-1 pl-3 leading-5 wrap-break-word",
                id === current
                  ? "border-accent font-medium text-accent"
                  : "border-transparent text-text-muted hover:border-border-strong hover:text-text",
              )}
            >
              {text}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export const AnswerText = memo(function AnswerText({
  companyId,
  name,
  text,
  hasContents = false,
}: {
  companyId: string;
  name: string;
  text: string;
  hasContents?: boolean;
}) {
  const { hash } = useLocation();
  const [RichText] = useState(() => loadedRichText() ?? LazyRichText);
  const [sections, setSections] = useState<Section[]>([]);
  const [arrived] = useState(() => decodedAnchor(hash));
  const reading = useMemo<Reading>(
    () => ({
      companyId,
      epicKey: null,
      documents: [],
      idPrefix: `${name}-`,
      keyLink: (key) => {
        if (key === GLOBAL_EPIC_KEY || key.startsWith("B-")) {
          return { to: `/${companyId}/bugs${key.startsWith("B-") ? bugLink(key) : ""}` };
        }
        return key.startsWith("EP-") ? { to: `/${companyId}/epicos/${key}` } : {};
      },
      documentLink: () => "",
      sectionLink: (anchor) => `#${anchor}`,
      sectionNote: () => null,
      goTo: (anchor) => scrollTo(`secao-${anchor}`),
      enlarge: () => {},
    }),
    [companyId, name],
  );
  const ready = useCallback(
    (found: Section[]) => setSections(found.filter(({ level }) => level === TOP_LEVEL)),
    [],
  );
  useEffect(() => {
    const wanted = sections.find(({ anchor }) => arrived !== "" && matchesAnchor(anchor, arrived));
    if (wanted) scrollTo(wanted.id);
  }, [sections, arrived]);
  const showsContents = hasContents && sections.length >= MIN_SECTIONS;

  return (
    <ReadingProvider value={reading}>
      <div className={cx(showsContents && "xl:grid xl:grid-cols-[minmax(0,1fr)_14rem] xl:gap-10")}>
        <div className="min-w-0">
          <Suspense fallback={<Skeleton label="Montando o texto" />}>
            <RichText text={text} {...(hasContents ? { onReady: ready } : {})} />
          </Suspense>
        </div>
        {showsContents && <AnswerContents sections={sections} />}
      </div>
    </ReadingProvider>
  );
});
