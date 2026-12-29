import { Check, Copy, MessageSquarePlus } from "lucide-react";
import { useCopy } from "./use-copy.ts";

export function CommandLine({
  command,
  newConversation = false,
}: {
  command: string;
  newConversation?: boolean;
}) {
  const { isCopied, copy } = useCopy("selecione o texto do atalho e copie à mão.");
  const Icon = isCopied ? Check : Copy;

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex max-w-full items-stretch overflow-hidden rounded-md border border-border bg-surface">
        <code className="min-w-0 py-1.5 pr-2 pl-3 font-mono text-sm wrap-break-word">
          {command}
        </code>
        <button
          type="button"
          onClick={() => void copy(command)}
          aria-label={`Copiar ${command}`}
          title="Copiar"
          className="flex w-8 shrink-0 items-center justify-center border-l border-border text-text-muted -outline-offset-2 hover:bg-surface-sunken hover:text-text"
        >
          <Icon aria-hidden className="size-4" />
        </button>
      </span>
      <span aria-live="polite" className="sr-only">
        {isCopied ? "Copiado" : ""}
      </span>
      {newConversation && (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-text-muted">
          <MessageSquarePlus aria-hidden className="size-4" />
          Conversa nova
        </span>
      )}
    </span>
  );
}
