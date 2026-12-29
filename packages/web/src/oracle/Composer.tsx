import { MAX_ORACLE_ATTACHMENTS, requireOracleFile } from "@flux/core";
import { FileText, Paperclip, SendHorizontal, Square, X } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import type { OracleSend } from "../api/oracle.ts";
import { cx } from "../lib/class-names.ts";
import { formatSize } from "../lib/format.ts";
import { Button, IconButton } from "../ui/Button.tsx";

type Picked = { id: string; file: File };

const named = (file: File, position: number): File =>
  file.type.startsWith("image/") && file.name.startsWith("image.")
    ? new File([file], `imagem-colada-${position}.${file.type.split("/")[1]}`, { type: file.type })
    : file;

export function Composer({
  label,
  placeholder,
  text,
  onText,
  onSend,
  isSending,
  onStop,
  isStopping = false,
  field,
  isLarge = false,
  below,
}: {
  label: string;
  placeholder: string;
  text: string;
  onText: (text: string) => void;
  onSend: (message: OracleSend) => Promise<unknown>;
  isSending: boolean;
  onStop?: (() => void) | undefined;
  isStopping?: boolean;
  field?: RefObject<HTMLTextAreaElement | null>;
  isLarge?: boolean;
  below?: ReactNode;
}) {
  const [files, setFiles] = useState<Picked[]>([]);
  const [refusals, setRefusals] = useState<string[]>([]);
  const [isOver, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pasted = useRef(0);

  const add = (chosen: readonly File[]) => {
    const refused: string[] = [];
    const accepted: Picked[] = [];
    for (const file of chosen) {
      const check = requireOracleFile(file.name, file.size);
      if (!check.ok) refused.push(check.message);
      else if (files.length + accepted.length >= MAX_ORACLE_ATTACHMENTS) {
        refused.push(`Cada mensagem leva até ${MAX_ORACLE_ATTACHMENTS} arquivos.`);
        break;
      } else accepted.push({ id: crypto.randomUUID(), file });
    }
    setRefusals(refused);
    setFiles([...files, ...accepted]);
  };

  const canSend = text.trim() !== "" && !isSending && !onStop;
  const send = async () => {
    if (!canSend) return;
    try {
      await onSend({ text, files: files.map(({ file }) => file) });
    } catch {
      return;
    }
    setFiles([]);
    setRefusals([]);
  };

  return (
    <form
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        add([...event.dataTransfer.files]);
      }}
      className={cx(
        "rounded-lg border bg-surface-raised shadow-sm focus-within:border-accent focus-within:ring-1 focus-within:ring-accent",
        isOver ? "border-accent bg-accent-soft" : "border-border-strong",
      )}
    >
      <textarea
        ref={field}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={({ target }) => onText(target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void send();
        }}
        onPaste={(event) => {
          const chosen = [...event.clipboardData.files];
          if (chosen.length === 0) return;
          event.preventDefault();
          add(
            chosen.map((file) => {
              pasted.current += 1;
              return named(file, pasted.current);
            }),
          );
        }}
        className={cx(
          "field-sizing-content block w-full resize-none bg-transparent px-4 pt-3 pb-2 outline-none placeholder:text-text-muted",
          isLarge ? "min-h-36 max-h-120 text-base leading-7" : "min-h-12 max-h-60",
        )}
      />
      {files.length > 0 && (
        <ul aria-label="Anexos escolhidos" className="flex flex-wrap gap-2 px-4 py-2">
          {files.map(({ id, file }) => (
            <li
              key={id}
              className="flex max-w-xs items-center gap-2 rounded-md border border-border bg-surface pl-2"
            >
              <FileText aria-hidden className="size-4 shrink-0 text-text-muted" />
              <span className="truncate">{file.name}</span>
              <span className="shrink-0 text-xs text-text-muted">{formatSize(file.size)}</span>
              <IconButton
                icon={X}
                label={`Remover ${file.name}`}
                onClick={() => setFiles(files.filter((picked) => picked.id !== id))}
              />
            </li>
          ))}
        </ul>
      )}
      {refusals.length > 0 && (
        <ul role="alert" className="px-4 py-1 text-danger">
          {refusals.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2 px-2 pb-2">
        <IconButton
          icon={Paperclip}
          label="Anexar arquivos"
          title="Anexar arquivos. Também dá para arrastar ou colar aqui"
          onClick={() => input.current?.click()}
        />
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Anexos"
          onChange={({ target }) => {
            add([...(target.files ?? [])]);
            target.value = "";
          }}
        />
        <div className="min-w-0 grow text-xs text-text-muted">{below}</div>
        {onStop ? (
          <Button icon={Square} loading={isStopping} onClick={onStop}>
            Parar
          </Button>
        ) : (
          <Button
            type="submit"
            variant="primary"
            icon={SendHorizontal}
            loading={isSending}
            disabled={text.trim() === ""}
          >
            Analisar
          </Button>
        )}
      </div>
    </form>
  );
}
