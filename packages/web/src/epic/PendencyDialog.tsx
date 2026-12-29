import type { Pendency } from "@flux/core";
import { type FormEvent, useId, useState } from "react";
import { useCommand } from "../api/epics.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Textarea } from "../ui/Field.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { showToast } from "../ui/toast-store.ts";
import { FormError } from "./FormError.tsx";

export const answerLabel = ({ kind }: Pendency): string =>
  kind === "dependencia" ? "Chegou a resposta" : "Responder";

const HOLDS: Record<Pendency["blocks"]["scope"], string> = {
  inicio: "o início da execução",
  tarefa: "uma tarefa",
  publicacao: "a publicação",
  subida: "a subida",
  nada: "",
};

export function holdsText({ blocks: { scope, ref } }: Pendency): string {
  const held = ref ?? HOLDS[scope];
  return held ? `Segura ${held}.` : "Não segura nada.";
}

export function PendencyDialog({
  companyId,
  pendency,
  onClose,
}: {
  companyId: string;
  pendency: Pendency;
  onClose: () => void;
}) {
  const { key, title, detail, options, recommendation, kind } = pendency;
  const [option, setOption] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [isMissing, setMissing] = useState(false);
  const answer = useCommand(companyId, { silent: true });
  const form = useId();
  const isExternal = kind === "dependencia";
  const hasOptions = options.length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const written = [option, text.trim()].filter(Boolean).join(". ");
    if (!written) {
      setMissing(true);
      return;
    }
    await answer.mutateAsync({ path: `/pendencias/${key}/resolver`, body: { answer: written } });
    showToast({ kind: "success", message: `${key} respondida` });
    onClose();
  };

  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={form} variant="primary" loading={answer.isPending}>
            {isExternal ? "Registrar resposta" : "Decidir"}
          </Button>
        </>
      }
    >
      <form
        id={form}
        onSubmit={(event) => void submit(event).catch(() => {})}
        className="space-y-5"
      >
        <div className="space-y-2">
          {detail && <FormattedText text={detail} keepsLines opensAside />}
          <p className="text-text-muted">
            <span className="font-mono">{key}</span>. {holdsText(pendency)}
          </p>
        </div>
        {hasOptions && (
          <fieldset>
            <legend className="font-semibold">Escolha uma resposta</legend>
            <div className="mt-2 divide-y divide-border rounded-md border border-border-strong">
              {options.map((item) => (
                <label
                  key={item}
                  className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-surface has-checked:bg-accent-soft"
                >
                  <input
                    type="radio"
                    name={form}
                    checked={option === item}
                    onChange={() => {
                      setOption(item);
                      setMissing(false);
                    }}
                    className="size-4 shrink-0 accent-accent"
                  />
                  <span className="grow">{item}</span>
                  {item === recommendation && <Badge>Recomendada</Badge>}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {recommendation && !options.includes(recommendation) && (
          <p>
            <span className="font-semibold">Recomendação:</span> {recommendation}
          </p>
        )}
        <Field
          label={hasOptions ? "Observação" : "Sua resposta"}
          optional={hasOptions}
          error={isMissing && "Escolha ou escreva a resposta."}
        >
          <Textarea
            value={text}
            onChange={({ target }) => {
              setText(target.value);
              setMissing(false);
            }}
          />
        </Field>
        <FormError error={answer.error} />
      </form>
    </Dialog>
  );
}
