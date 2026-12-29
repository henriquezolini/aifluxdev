import { type DocumentMeta, type DocumentView, documentTitle } from "@flux/core";
import { FileDown } from "lucide-react";
import { formatSize } from "../lib/format.ts";
import { BUTTON_LINK } from "../ui/Button.tsx";
import { CodeBlock } from "../ui/CodeBlock.tsx";
import { contentUrl } from "./links.ts";

const MAX_LINES = 5000;

export function TextFile({ text, extension }: { text: string; extension: string }) {
  const lines = text.split("\n");
  const isCut = lines.length > MAX_LINES;
  return (
    <>
      {isCut && (
        <p className="text-text-muted">
          Aqui estão as primeiras {MAX_LINES.toLocaleString("pt-BR")} de{" "}
          {lines.length.toLocaleString("pt-BR")} linhas. Baixe o arquivo para ver tudo.
        </p>
      )}
      <CodeBlock
        text={isCut ? lines.slice(0, MAX_LINES).join("\n") : text.replace(/\n$/, "")}
        language={extension}
      />
    </>
  );
}

export function OtherFile({
  document,
  version,
  view,
}: {
  document: DocumentMeta;
  version: number;
  view: DocumentView;
}) {
  const url = contentUrl(document, version);
  const size = document.versions.find(({ n }) => n === version)?.bytes ?? 0;
  return (
    <div className="flex flex-col items-center gap-1 py-8 text-center">
      <FileDown aria-hidden className="size-8 text-text-muted" />
      <p className="mt-2 font-semibold wrap-anywhere">{documentTitle(document)}</p>
      <p className="text-text-muted">
        {document.extension.toUpperCase()}, {formatSize(size)}
      </p>
      <p className="max-w-prose text-text-muted">
        {view === "pdf"
          ? "O PDF abre fora desta página, no leitor do navegador."
          : "Este tipo de arquivo não abre aqui. Baixe para ver."}
      </p>
      <div className="mt-4 flex gap-2">
        {view === "pdf" && (
          <a href={url} target="_blank" rel="noopener noreferrer" className={BUTTON_LINK}>
            Abrir em outra aba
          </a>
        )}
        <a href={url} download className={BUTTON_LINK}>
          Baixar
        </a>
      </div>
    </div>
  );
}
