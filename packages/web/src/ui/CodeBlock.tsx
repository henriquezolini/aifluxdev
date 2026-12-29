import { Check, Copy, WrapText } from "lucide-react";
import { useState } from "react";
import { cx } from "../lib/class-names.ts";
import { Button } from "./Button.tsx";
import { useCopy } from "./use-copy.ts";

export function CodeBlock({ text, language = "" }: { text: string; language?: string }) {
  const [isWrapped, setWrapped] = useState(false);
  const { isCopied, copy } = useCopy("selecione o texto e copie à mão.");
  const name = language ? `Código ${language}` : "Código";
  return (
    <figure
      aria-label={name}
      className="my-5 in-data-compact:my-3 overflow-hidden rounded-md border border-border print:break-inside-avoid"
    >
      <div className="flex min-h-9 items-center gap-1 border-b border-border bg-surface pr-1 pl-4 print:hidden">
        <span className="grow font-mono text-xs text-text-muted">{language}</span>
        <Button
          variant="quiet"
          size="sm"
          icon={WrapText}
          aria-pressed={isWrapped}
          className="aria-pressed:bg-surface-sunken aria-pressed:text-text"
          onClick={() => setWrapped(!isWrapped)}
        >
          Quebrar linhas
        </Button>
        <Button
          variant="quiet"
          size="sm"
          icon={isCopied ? Check : Copy}
          onClick={() => void copy(text)}
        >
          {isCopied ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <pre
        // biome-ignore lint/a11y/noNoninteractiveTabindex: rola com o teclado
        tabIndex={0}
        className={cx(
          "overflow-x-auto px-4 py-3 font-mono text-sm leading-6 -outline-offset-2 print:whitespace-pre-wrap",
          isWrapped && "wrap-anywhere whitespace-pre-wrap",
        )}
      >
        <code>{text}</code>
      </pre>
    </figure>
  );
}
