import { REFERENCE_EXTENSIONS, requireReferenceFormat, requireSize } from "@flux/core";
import { CircleAlert, FileText, Trash2, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Attachment } from "../api/epics.ts";
import { cx } from "../lib/class-names.ts";
import { formatSize } from "../lib/format.ts";
import { Button, IconButton } from "../ui/Button.tsx";
import { Input } from "../ui/Field.tsx";

export type Draft = Attachment & { id: string };

const ACCEPTED = REFERENCE_EXTENSIONS.map((extension) => `.${extension}`).join(",");

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return (
    <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface text-text-muted">
      {url ? (
        <img src={url} alt={`Miniatura de ${file.name}`} className="size-full object-cover" />
      ) : (
        <FileText aria-hidden className="size-6" />
      )}
    </span>
  );
}

const pastedName = (file: File, position: number) =>
  new File([file], `imagem-colada-${position}.${file.type.split("/")[1] ?? "png"}`, {
    type: file.type,
  });

export function ReferencePicker({
  drafts,
  onChange,
  failure = null,
}: {
  drafts: readonly Draft[];
  onChange: (drafts: Draft[]) => void;
  failure?: string | null;
}) {
  const [refusals, setRefusals] = useState<string[]>([]);
  const [isOver, setOver] = useState(false);
  const pasted = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const help = useId();

  const add = (files: readonly File[]) => {
    if (files.length === 0) return;
    const refused: string[] = [];
    const accepted: Draft[] = [];
    for (const file of files) {
      const checks = [requireReferenceFormat(file.name), requireSize(file.size, file.name)];
      const failed = checks.find((check) => !check.ok);
      if (failed && !failed.ok) refused.push(failed.message);
      else accepted.push({ id: crypto.randomUUID(), file, description: "" });
    }
    setRefusals(refused);
    if (accepted.length > 0) onChange([...drafts, ...accepted]);
  };
  const latest = useRef(add);
  useEffect(() => {
    latest.current = add;
  });

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])];
      if (files.length === 0) return;
      event.preventDefault();
      latest.current(
        files.map((file) => {
          if (!file.type.startsWith("image/")) return file;
          pasted.current += 1;
          return pastedName(file, pasted.current);
        }),
      );
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, []);

  return (
    <div className="space-y-4">
      <section
        aria-label="Enviar arquivos"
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
          "flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-8 text-center",
          isOver ? "border-accent bg-accent-soft" : "border-border-strong",
        )}
      >
        <Button icon={Upload} aria-describedby={help} onClick={() => input.current?.click()}>
          Escolher arquivos
        </Button>
        <p id={help} className="text-text-muted">
          Ou solte aqui, ou cole uma imagem. Imagem, PDF, planilha ou texto, até 25 MB cada.
        </p>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept={ACCEPTED}
          aria-label="Arquivos de referência"
          onChange={({ target }) => {
            add([...(target.files ?? [])]);
            target.value = "";
          }}
        />
      </section>
      {refusals.length > 0 && (
        <ul role="alert" className="space-y-1 text-danger">
          {refusals.map((message) => (
            <li key={message} className="flex items-start gap-1.5">
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {message}
            </li>
          ))}
        </ul>
      )}
      {drafts.length > 0 && (
        <ul aria-label="Arquivos escolhidos" className="divide-y divide-border">
          {drafts.map(({ id, file, description }) => {
            const hasFailed = failure?.includes(file.name) ?? false;
            return (
              <li key={id} className="flex items-center gap-4 py-3">
                <Preview file={file} />
                <div className="min-w-0 grow space-y-1.5">
                  <p className="flex items-baseline gap-2">
                    <span className="truncate font-medium">{file.name}</span>
                    <span className="shrink-0 text-text-muted">{formatSize(file.size)}</span>
                    {hasFailed && <span className="font-medium text-danger">Este falhou</span>}
                  </p>
                  <Input
                    aria-label={`O que é ${file.name}`}
                    placeholder="O que é isto? Por exemplo: tela atual de cadastro"
                    value={description}
                    onChange={({ target }) =>
                      onChange(
                        drafts.map((draft) =>
                          draft.id === id ? { ...draft, description: target.value } : draft,
                        ),
                      )
                    }
                  />
                </div>
                <IconButton
                  icon={Trash2}
                  label={`Remover ${file.name}`}
                  onClick={() => onChange(drafts.filter((draft) => draft.id !== id))}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
