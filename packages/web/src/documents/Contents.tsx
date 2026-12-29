import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { cx } from "../lib/class-names.ts";
import { matchesAnchor } from "./links.ts";
import { type Section, useReading } from "./reading.ts";

const READING_LINE = 80;
const TOP_LEVEL = 3;

const topOf = ({ id }: Section): number =>
  document.getElementById(id)?.getBoundingClientRect().top ?? 0;

function currentSection(sections: readonly Section[], hash: string): Section | undefined {
  const { scrollHeight, clientHeight } = document.documentElement;
  const isAtEnd = scrollHeight > clientHeight && window.scrollY + clientHeight >= scrollHeight - 2;
  if (!isAtEnd) {
    return sections.findLast((section) => topOf(section) <= READING_LINE) ?? sections[0];
  }
  const asked = sections.find(({ anchor }) => hash !== "" && matchesAnchor(anchor, hash));
  return asked && topOf(asked) >= 0 ? asked : sections.at(-1);
}

export function useCurrentSection(sections: readonly Section[]): string | undefined {
  const { hash } = useLocation();
  const [current, setCurrent] = useState<string>();
  useEffect(() => {
    const update = () => setCurrent(currentSection(sections, hash)?.id);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [sections, hash]);
  return current;
}

function Entries({
  sections,
  current,
  onSelect,
}: {
  sections: readonly Section[];
  current: string | undefined;
  onSelect?: () => void;
}) {
  const { sectionLink, goTo } = useReading();
  return (
    <ul className="space-y-0.5 border-l border-border">
      {sections
        .filter(({ level }) => level <= TOP_LEVEL + 1)
        .map(({ id, anchor, text, level }) => {
          const isCurrent = id === current;
          return (
            <li key={id}>
              <Link
                to={sectionLink(anchor)}
                replace
                aria-current={isCurrent ? "location" : undefined}
                onClick={() => {
                  onSelect?.();
                  goTo(anchor);
                }}
                className={cx(
                  "-ml-px block border-l-2 py-1 pr-1 leading-5 wrap-break-word",
                  level === TOP_LEVEL ? "pl-3" : "pl-6",
                  isCurrent
                    ? "border-accent font-medium text-accent"
                    : "border-transparent text-text-muted hover:border-border-strong hover:text-text",
                )}
              >
                {text}
              </Link>
            </li>
          );
        })}
    </ul>
  );
}

export function ContentsSide({ sections }: { sections: readonly Section[] }) {
  const current = useCurrentSection(sections);
  const box = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: acompanha a seção que está sendo lida
  useEffect(() => {
    const { current: nav } = box;
    const link = nav?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!nav || !link) return;
    const [area, item] = [nav.getBoundingClientRect(), link.getBoundingClientRect()];
    const isHidden = item.top < area.top || item.bottom > area.bottom;
    if (isHidden) nav.scrollTop += item.top - area.top - area.height / 2;
  }, [current]);
  return (
    <nav
      ref={box}
      aria-label="Sumário"
      className="sticky top-0 hidden max-h-dvh self-start overflow-y-auto py-6 @5xl:block print:hidden"
    >
      <p className="mb-2 font-semibold">Neste documento</p>
      <Entries sections={sections} current={current} />
    </nav>
  );
}

export function ContentsMenu({ sections }: { sections: readonly Section[] }) {
  const [isOpen, setOpen] = useState(false);
  const current = useCurrentSection(sections);
  const name = sections.find(({ id }) => id === current)?.text;
  return (
    <nav
      aria-label="Sumário"
      className="sticky top-0 z-10 border-b border-border bg-surface-raised @5xl:hidden print:hidden"
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className="flex w-full items-center gap-2 px-6 py-3 text-left -outline-offset-2"
      >
        <span className="shrink-0 font-semibold">Neste documento</span>
        <span className="min-w-0 grow truncate text-text-muted">{name}</span>
        <ChevronDown
          aria-hidden
          className={cx("size-4 shrink-0 text-text-muted", isOpen && "rotate-180")}
        />
      </button>
      {isOpen && (
        <div className="max-h-96 overflow-y-auto border-t border-border px-6 py-3">
          <Entries sections={sections} current={current} onSelect={() => setOpen(false)} />
        </div>
      )}
    </nav>
  );
}
