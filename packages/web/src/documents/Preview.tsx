import { Suspense, useMemo } from "react";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { LazyRichText } from "./LazyRichText.tsx";
import type { ReaderLinks } from "./Reader.tsx";
import { type Reading, ReadingProvider } from "./reading.ts";

export function Preview({
  text,
  links,
  sectionLink,
}: {
  text: string;
  links: ReaderLinks;
  sectionLink: (anchor: string) => string;
}) {
  const companyId = useCurrentCompany().id;
  const reading = useMemo<Reading>(
    () => ({ ...links, companyId, sectionLink, goTo: () => {}, enlarge: () => {} }),
    [links, companyId, sectionLink],
  );
  return (
    <ReadingProvider value={reading}>
      <Suspense fallback={<Skeleton label="Montando a pré-visualização" />}>
        <LazyRichText text={text} />
      </Suspense>
    </ReadingProvider>
  );
}
