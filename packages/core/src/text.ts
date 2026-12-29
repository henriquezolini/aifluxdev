export function withoutAccents(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function plainWords(text: string): string {
  return withoutAccents(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function slugify(text: string, maxLength = 40): string {
  const slug = withoutAccents(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (slug.length <= maxLength) return slug;
  const cut = slug.slice(0, maxLength + 1);
  return cut.includes("-") ? cut.slice(0, cut.lastIndexOf("-")) : slug.slice(0, maxLength);
}

export function markCodeLines(lines: readonly string[]): { line: string; isCode: boolean }[] {
  let fence: string | null = null;
  return lines.map((line) => {
    const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(line.replace(/\r$/, ""));
    const [, ticks = "", rest = ""] = mark ?? [];
    if (fence !== null) {
      if (ticks.startsWith(fence) && rest.trim() === "") fence = null;
      return { line, isCode: true };
    }
    if (!ticks || (ticks.startsWith("`") && rest.includes("`"))) return { line, isCode: false };
    fence = ticks;
    return { line, isCode: true };
  });
}

export function withoutCodeBlocks(markdown: string): string {
  return markCodeLines(markdown.split(/\r?\n/))
    .filter(({ isCode }) => !isCode)
    .map(({ line }) => line)
    .join("\n");
}

function headingsOf(markdown: string, levels: readonly number[]): string[] {
  return withoutCodeBlocks(markdown)
    .split("\n")
    .flatMap((line) => {
      const heading = /^ {0,3}(#{1,6})\s+(.+)$/.exec(line);
      if (!heading?.[1] || !heading[2] || !levels.includes(heading[1].length)) return [];
      return [plainWords(heading[2].replace(/^\s*\d+(?:\.\d+)*\s*[.):–-]?\s+/, ""))];
    });
}

export function missingHeadings(
  markdown: string,
  required: readonly string[],
  levels: readonly number[],
): string[] {
  const present = headingsOf(markdown, levels);
  return required.filter((title) => {
    const wanted = plainWords(title);
    return !present.some((heading) => heading === wanted || heading.startsWith(`${wanted} `));
  });
}

export type Section = { heading: string; body: string };

export function sectionsOf(markdown: string): { lead: string; sections: Section[] } {
  const lines = markCodeLines(markdown.split(/\r?\n/));
  const headingAt = (index: number) => {
    const { line = "", isCode = true } = lines[index] ?? {};
    return isCode ? null : (/^ {0,3}##\s+(.+?)\s*#*$/.exec(line)?.[1] ?? null);
  };
  const starts = lines.flatMap((_, index) => (headingAt(index) === null ? [] : [index]));
  const textIn = (from: number, to: number | undefined) =>
    lines
      .slice(from, to)
      .map(({ line }) => line)
      .join("\n")
      .trim();
  return {
    lead: textIn(0, starts[0]),
    sections: starts.map((start, position) => ({
      heading: headingAt(start) ?? "",
      body: textIn(start + 1, starts[position + 1]),
    })),
  };
}

const findSection = (markdown: string, matches: (heading: string) => boolean): Section | null =>
  sectionsOf(markdown).sections.find(({ heading }) => matches(plainWords(heading))) ?? null;

export function stepNumberOf(heading: string): number | null {
  const n = /^passo (\d+)(?: |$)/.exec(plainWords(heading))?.[1];
  return n === undefined ? null : Number(n);
}

export function stepExcerpt(script: string, n: number): Section | null {
  return findSection(script, (heading) => stepNumberOf(heading) === n);
}

export function guideExcerpt(
  guide: string,
  { title, part, parts }: { title: string; part: number; parts: number },
): Section | null {
  const steps = sectionsOf(guide).sections.filter(({ heading }) => stepNumberOf(heading) !== null);
  const wanted = plainWords(title);
  const [named, ...others] = steps.filter(
    ({ heading }) => plainWords(heading).replace(/^passo \d+ ?/, "") === wanted,
  );
  if (named && others.length === 0) return named;
  return steps.length === parts ? (steps[part - 1] ?? null) : null;
}

export function sectionOf(markdown: string, title: string): string | null {
  const wanted = plainWords(title);
  return findSection(markdown, (heading) => heading === wanted)?.body ?? null;
}
