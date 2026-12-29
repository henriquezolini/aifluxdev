import { markCodeLines, sectionsOf } from "./text.ts";

export type DescriptionPart = { title: string | null; text: string };
export type BugDescription = {
  main: DescriptionPart[];
  notes: DescriptionPart[];
  more: DescriptionPart[];
};

const NAMED = /^([-*]\s+)?\*\*([^*]+?)[:.]?\*\*[:.]?\s*(.*)$/;

function namedParts(text: string): DescriptionPart[] | null {
  const parts: DescriptionPart[] = [];
  let isBullet = false;
  for (const { line, isCode } of markCodeLines(text.trim().split(/\r?\n/))) {
    const [whole, bullet, title = "", rest = ""] = (!isCode && NAMED.exec(line)) || [];
    const last = parts.at(-1);
    if (whole !== undefined) {
      isBullet = bullet !== undefined;
      parts.push({ title: title.trim(), text: rest });
    } else if (!last) return null;
    else if (isBullet && !isCode && line.trim() !== "" && !/^\s/.test(line)) return null;
    else last.text += `\n${isBullet ? line.replace(/^ {1,2}/, "") : line}`;
  }
  const filled = parts.map((part) => ({ ...part, text: part.text.trim() }));
  return filled.length > 0 && filled.every((part) => part.text !== "") ? filled : null;
}

export function describeBug(markdown: string): BugDescription {
  const { lead, sections } = sectionsOf(markdown);
  const read = sections.map(({ heading, body }) => ({
    whole: { title: heading, text: body },
    named: namedParts(body),
  }));
  const hasNamed = read.some(({ named }) => named !== null);
  const plain = read.filter(({ named }) => named === null).map(({ whole }) => whole);
  const notes = lead === "" ? [] : namedParts(lead);
  const intro = notes === null ? [{ title: null, text: lead }] : [];
  return {
    main: [...intro, ...(hasNamed ? read.flatMap(({ named }) => named ?? []) : plain)].filter(
      ({ text }) => text !== "",
    ),
    notes: notes ?? [],
    more: hasNamed ? plain.filter(({ text }) => text !== "") : [],
  };
}
