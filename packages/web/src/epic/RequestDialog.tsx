import type { Epic, EpicRequest } from "@flux/core";
import { type FormEvent, useId, useState } from "react";
import { useCommand } from "../api/epics.ts";
import { Button } from "../ui/Button.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Field, Textarea } from "../ui/Field.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { FormError } from "./FormError.tsx";

export const requestCommand = (key: string): string => `/flux:pedir ${key}`;

const HINTS = {
  normal: (key: string) =>
    `O Claude lê o pedido junto com as tarefas, pendências, decisões e documentos de ${key}, e responde sem mudar a fase.`,
  global: () =>
    "O Claude lê os bugs e o código, e responde sem corrigir nada. Descarte de bug vem como proposta, para você aprovar.",
};
const EXAMPLES = {
  normal: "Revise as pendências abertas e diga quais ainda fazem sentido.",
  global: "Revise os bugs e proponha descartar os que só acontecem no sistema antigo.",
};

export function RequestDialog({ epic, onClose }: { epic: Epic; onClose: () => void }) {
  const [text, setText] = useState("");
  const [isMissing, setMissing] = useState(false);
  const [saved, setSaved] = useState<EpicRequest | null>(null);
  const command = useCommand(epic.companyId, { silent: true });
  const form = useId();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) {
      setMissing(true);
      return;
    }
    const reply = await command.mutateAsync({
      path: `/epicos/${epic.key}/pedidos`,
      body: { text: text.trim() },
    });
    setSaved((reply as { request: EpicRequest }).request);
  };

  if (saved) {
    return (
      <Dialog
        title={`${saved.key} registrado`}
        onClose={onClose}
        footer={
          <Button variant="primary" onClick={onClose}>
            Fechar
          </Button>
        }
      >
        <div className="space-y-4">
          <p>Abra uma conversa nova do Claude Code na pasta da empresa e digite:</p>
          <CommandLine command={requestCommand(saved.key)} newConversation />
          <p className="text-text-muted">
            A resposta aparece nesta página, em Pedidos, e no Início, em Sua vez.
          </p>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      title="Pedir ao Claude"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={form} variant="primary" loading={command.isPending}>
            Registrar pedido
          </Button>
        </>
      }
    >
      <form
        id={form}
        onSubmit={(event) => void submit(event).catch(() => {})}
        className="space-y-5"
      >
        <Field
          label="O que você quer"
          hint={HINTS[epic.kind](epic.key)}
          error={isMissing && "Escreva o pedido."}
        >
          <Textarea
            value={text}
            height="min-h-32 max-h-96"
            placeholder={EXAMPLES[epic.kind]}
            onChange={({ target }) => {
              setText(target.value);
              setMissing(false);
            }}
          />
        </Field>
        <FormError error={command.error} />
      </form>
    </Dialog>
  );
}
