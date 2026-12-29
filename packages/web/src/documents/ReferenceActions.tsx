import type { DocumentMeta } from "@flux/core";
import { PenLine, Trash2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import type { ApiError } from "../api/client.ts";
import { useCommand } from "../api/epics.ts";
import { FormError } from "../epic/FormError.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Textarea } from "../ui/Field.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { showToast } from "../ui/toast-store.ts";

type Props = { reference: DocumentMeta; onClose: () => void };

function DescribeDialog({ reference: { id, companyId, title, description }, onClose }: Props) {
  const [text, setText] = useState(description);
  const save = useCommand(companyId, { silent: true });
  const form = useId();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await save.mutateAsync({
        path: `/documentos/${id}`,
        body: { description: text.trim() },
        method: "patch",
      });
      showToast({ kind: "success", message: "Descrição salva" });
      onClose();
    } catch {}
  };
  return (
    <Dialog
      title={`Editar a descrição de ${title}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={form} variant="primary" loading={save.isPending}>
            Salvar
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={submit} className="space-y-5">
        <Field label="O que é isto" hint="O Claude lê esta descrição junto com o arquivo.">
          <Textarea value={text} maxLength={500} onChange={({ target }) => setText(target.value)} />
        </Field>
        <FormError error={save.error as ApiError | null} />
      </form>
    </Dialog>
  );
}

function RemoveDialog({
  reference: { id, companyId, title },
  onClose,
  onRemoved,
}: Props & { onRemoved: () => void }) {
  const remove = useCommand(companyId, { silent: true });
  const submit = async () => {
    try {
      await remove.mutateAsync({ path: `/documentos/${id}/remover` });
      showToast({ kind: "success", message: `${title} removida` });
      onClose();
      onRemoved();
    } catch {}
  };
  return (
    <Dialog
      title={`Remover ${title}?`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={remove.isPending} onClick={submit}>
            Remover
          </Button>
        </>
      }
    >
      <p>Ela sai daqui e das próximas ordens do Claude. A remoção fica no histórico do épico.</p>
      <FormError error={remove.error as ApiError | null} />
    </Dialog>
  );
}

export function ReferenceActions({
  reference,
  onRemoved,
}: {
  reference: DocumentMeta;
  onRemoved: () => void;
}) {
  const [open, setOpen] = useState<"descrever" | "remover" | null>(null);
  const close = () => setOpen(null);
  return (
    <>
      <Button icon={PenLine} onClick={() => setOpen("descrever")}>
        Editar descrição
      </Button>
      <Button variant="danger" icon={Trash2} onClick={() => setOpen("remover")}>
        Remover
      </Button>
      {open === "descrever" && <DescribeDialog reference={reference} onClose={close} />}
      {open === "remover" && (
        <RemoveDialog reference={reference} onClose={close} onRemoved={onRemoved} />
      )}
    </>
  );
}
