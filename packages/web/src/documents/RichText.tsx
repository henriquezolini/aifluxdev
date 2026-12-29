import { documentTitle, viewOf } from "@flux/core";
import { Link2, Square, SquareCheck } from "lucide-react";
import {
  type ComponentProps,
  Fragment,
  memo,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
} from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import { Link } from "react-router";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { cx } from "../lib/class-names.ts";
import { CodeBlock } from "../ui/CodeBlock.tsx";
import { Key } from "../ui/Key.tsx";
import { useCopy } from "../ui/use-copy.ts";
import { anchorOf, contentUrl, decodedAnchor, documentIn } from "./links.ts";
import { type Section, useReading } from "./reading.ts";
import { KEY_TAG, remarkReferences, remarkVisibleHtml } from "./remark-plugins.ts";

const SECTION_PREFIX = "secao-";
const LINK = "font-medium text-accent underline underline-offset-2 hover:text-accent-strong";
const CODE =
  "rounded bg-surface-sunken box-decoration-clone px-1 py-0.5 font-mono text-sm wrap-anywhere";
const CODE_BREAKS = /(?<=[/.,:;_=&?(){}[\]-])(?!(?<=:)\d)(?=[^/.,:;_=&?(){}[\]\s-])/;

const SCHEMA = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), KEY_TAG],
  clobber: [],
};

type HastNode = { value?: string; children?: HastNode[] };
const textOf = ({ value = "", children = [] }: HastNode): string =>
  value + children.map(textOf).join("");

const sectionAnchor = (id: string): string => anchorOf(id.replace(SECTION_PREFIX, ""));

const HEADINGS = {
  3: "mt-8 mb-3 border-t border-border pt-7 text-xl font-semibold tracking-tight first:mt-0 first:border-t-0 first:pt-0 [[data-heading]+&]:mt-5 [[data-heading]+&]:border-t-0 [[data-heading]+&]:pt-0 [hr+&]:mt-0 [hr+&]:border-t-0 [hr+&]:pt-0",
  4: "mt-9 mb-2 text-lg font-semibold first:mt-0",
  5: "mt-7 mb-2 text-base font-semibold first:mt-0",
  6: "mt-6 mb-2 text-base font-medium text-text-muted first:mt-0",
} as const;
const COMPACT_HEADINGS = {
  3: "mt-6 mb-2 text-base font-semibold first:mt-0",
  4: "mt-5 mb-1.5 font-semibold first:mt-0",
  5: "mt-4 mb-1.5 font-semibold text-text-muted first:mt-0",
  6: "mt-4 mb-1.5 font-medium text-text-muted first:mt-0",
} as const;

function SectionHeading({ id = "", children, node }: ComponentProps<"h2"> & ExtraProps) {
  const written = Number(node?.tagName.slice(1));
  const level = Math.min(Math.max(written + 1, 3), 6) as keyof typeof HEADINGS;
  const Heading = `h${level}` as const;
  const { sectionLink, sectionNote, isCompact } = useReading();
  const { isCopied, copy } = useCopy("copie o endereço do navegador.");
  const text = textOf((node ?? {}) as HastNode);
  const copyLink = () => {
    const { origin, pathname } = window.location;
    void copy(`${origin}${pathname}${sectionLink(sectionAnchor(id))}`);
  };
  return (
    <div
      data-heading
      className={cx(
        "group wrap-break-word print:break-after-avoid",
        (isCompact ? COMPACT_HEADINGS : HEADINGS)[level],
      )}
    >
      <Heading
        id={id}
        tabIndex={-1}
        data-section={level}
        data-title={text}
        className="inline scroll-mt-16 @5xl:scroll-mt-6"
      >
        {children}
      </Heading>
      {sectionNote(text)}
      {!isCompact && (
        <button
          type="button"
          aria-label={isCopied ? "Link copiado" : `Copiar o link de ${text}`}
          title={isCopied ? "Link copiado" : "Copiar o link desta seção"}
          onClick={copyLink}
          className={cx(
            "ml-2 inline-flex align-middle text-text-muted opacity-0 group-hover:opacity-100 hover:text-text focus-visible:opacity-100 print:hidden",
            isCopied && "text-success opacity-100",
          )}
        >
          <Link2 aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}

function Anchor({ href = "", children }: ComponentProps<"a">) {
  const { companyId, documents, documentLink, sectionLink, goTo } = useReading();
  if (href.startsWith("#")) {
    const anchor = decodedAnchor(href);
    return (
      <Link to={sectionLink(anchor)} replace className={LINK} onClick={() => goTo(anchor)}>
        {children}
      </Link>
    );
  }
  const inside = documentIn(href);
  if (inside) {
    const found = documents.find(({ id }) => id === inside.id);
    const place = found ? documentLink(found) : `/${companyId}/documentos/${inside.id}`;
    return (
      <Link to={`${place}${inside.anchor && `#${anchorOf(inside.anchor)}`}`} className={LINK}>
        {children}
      </Link>
    );
  }
  if (href.startsWith(`/${companyId}/`)) {
    return (
      <Link to={href} className={LINK}>
        {children}
      </Link>
    );
  }
  if (!/^(?:https?:|mailto:)/i.test(href)) return <code className={CODE}>{children}</code>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx(LINK, "wrap-anywhere")}>
      {children}
    </a>
  );
}

function Picture({ src = "", alt = "" }: ComponentProps<"img">) {
  const { documents, enlarge } = useReading();
  const written = String(src);
  const image = documents.find(({ id }) => id === documentIn(written)?.id);
  if (image && viewOf(image.extension) === "imagem") {
    return (
      <button
        type="button"
        title="Ampliar"
        onClick={() => enlarge(image)}
        className="my-5 block w-fit cursor-zoom-in overflow-hidden rounded-md border border-border"
      >
        <img src={contentUrl(image)} alt={alt || image.title} className="max-h-96 max-w-full" />
      </button>
    );
  }
  const label = alt || (image ? documentTitle(image) : "sem descrição");
  if (image || !/^https?:/i.test(written)) {
    return <span className="text-text-muted">Imagem não encontrada: {label}</span>;
  }
  return (
    <a href={written} target="_blank" rel="noopener noreferrer" className={LINK}>
      Imagem externa, não carregada: {label}
    </a>
  );
}

function Code({ node }: ExtraProps) {
  const inner = node?.children[0];
  const names = inner?.type === "element" ? inner.properties.className : undefined;
  const language = /^language-(.+)$/.exec(String(Array.isArray(names) ? names[0] : ""))?.[1];
  return (
    <CodeBlock
      text={textOf((node ?? {}) as HastNode).replace(/\n$/, "")}
      {...(language ? { language } : {})}
    />
  );
}

const CELL =
  "border-b border-border px-3 py-2.5 text-sm leading-6 tabular-nums first:sticky first:left-0 first:z-1 first:border-r first:pl-4 last:pr-4 [&_code]:wrap-break-word print:static print:min-w-0 print:px-1.5 print:text-xs print:whitespace-normal print:wrap-anywhere print:[&_code]:text-xs print:[&_code]:wrap-anywhere";

function cellWidth(node: ExtraProps["node"]): string {
  const { length } = textOf((node ?? {}) as HastNode).trim();
  if (length <= 16) return "whitespace-nowrap";
  return length <= 48 ? "min-w-32" : "min-w-44";
}

const breakable = (text: string): ReactNode =>
  text.split(CODE_BREAKS).map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: o texto é estático
    <Fragment key={index}>
      {index > 0 && <wbr className="hidden in-[table]:inline" />}
      {part}
    </Fragment>
  ));

const COMPONENTS = {
  h1: SectionHeading,
  h2: SectionHeading,
  h3: SectionHeading,
  h4: SectionHeading,
  h5: SectionHeading,
  h6: SectionHeading,
  a: Anchor,
  img: Picture,
  pre: Code,
  p: ({ children }) => (
    <p className="my-4 in-data-compact:my-3 in-data-lines:whitespace-pre-line first:mt-0 last:mb-0">
      {children}
    </p>
  ),
  ul: ({ children, className }) => (
    <ul
      className={cx(
        "my-4 space-y-1.5 in-data-compact:my-3 in-data-compact:space-y-1",
        className?.includes("contains-task-list")
          ? "list-none"
          : "list-disc pl-6 in-[li]:list-[circle]",
      )}
    >
      {children}
    </ul>
  ),
  ol: ({ children, start }) => (
    <ol
      start={start}
      className="my-4 list-decimal space-y-1.5 in-data-compact:my-3 in-data-compact:space-y-1 pl-6"
    >
      {children}
    </ol>
  ),
  li: ({ children, className }) => (
    <li
      className={cx(
        "[&>ol]:my-1.5 [&>p]:my-1.5 [&>ul]:my-1.5",
        className?.includes("task-list-item") ? "pl-6 [&>p>svg]:-ml-6 [&>svg]:-ml-6" : "pl-1",
      )}
    >
      {children}
    </li>
  ),
  input: ({ checked }) => {
    const Icon = checked ? SquareCheck : Square;
    return (
      <>
        <Icon aria-hidden className="mr-1 inline size-4 align-text-bottom text-text-muted" />
        <span className="sr-only">{checked ? "Feito: " : "Por fazer: "}</span>
      </>
    );
  },
  code: ({ children }) => (
    <code className={CODE}>{typeof children === "string" ? breakable(children) : children}</code>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-5 in-data-compact:my-3 border-l-4 border-border-strong pl-4 text-text-muted">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="my-10 border-border in-data-compact:my-5" />,
  table: ({ children }) => (
    <section
      aria-label="Tabela"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: rola com o teclado
      tabIndex={0}
      className="my-5 in-data-compact:my-3 overflow-x-auto rounded-md border border-border print:overflow-visible"
    >
      <table className="w-full border-separate border-spacing-0 text-left print:w-full [&_tbody>tr:last-child>td]:border-b-0">
        {children}
      </table>
    </section>
  ),
  th: ({ children, style, node }) => (
    <th
      style={style}
      className={cx(
        CELL,
        cellWidth(node),
        "border-b-border-strong bg-surface-sunken align-bottom font-semibold",
      )}
    >
      {children}
    </th>
  ),
  td: ({ children, style, node }) => (
    <td style={style} className={cx(CELL, cellWidth(node), "bg-surface-raised align-top")}>
      {children}
    </td>
  ),
  [KEY_TAG]: ({ children }: { children?: ReactNode }) => <KeyInText name={String(children)} />,
} as Components;

function KeyInText({ name }: { name: string }) {
  const { title, ...target } = useReading().keyLink(name);
  return (
    <span title={title}>
      <Key {...target}>{name}</Key>
    </span>
  );
}

const REMARK_PLUGINS = [remarkGfm, remarkVisibleHtml, remarkReferences];
const rehypePlugins = (prefix: string): ComponentProps<typeof ReactMarkdown>["rehypePlugins"] => [
  [rehypeSanitize, SCHEMA],
  [rehypeSlug, { prefix }],
];

const RichText = memo(function RichText({
  text,
  onReady,
}: {
  text: string;
  onReady?: (sections: Section[]) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const { isCompact = false, idPrefix = "" } = useReading();
  const own = useId();
  const plugins = useMemo(
    () => rehypePlugins(isCompact ? `${own}-` : SECTION_PREFIX + idPrefix),
    [isCompact, own, idPrefix],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: o texto novo muda os títulos
  useEffect(() => {
    const found = root.current?.querySelectorAll<HTMLElement>("[data-section]") ?? [];
    onReady?.(
      [...found].map((element) => ({
        id: element.id,
        anchor: sectionAnchor(element.id),
        text: element.dataset.title ?? "",
        level: Number(element.dataset.section),
      })),
    );
  }, [text, onReady]);
  return (
    <div
      ref={root}
      data-compact={isCompact || undefined}
      className={cx("wrap-break-word", isCompact ? "text-sm leading-6" : "text-base leading-7")}
    >
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={plugins}
        remarkRehypeOptions={{ footnoteLabel: "Notas", footnoteBackLabel: "Voltar ao texto" }}
        components={COMPONENTS}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});

export default RichText;
