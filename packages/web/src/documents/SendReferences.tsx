import type { Epic } from "@flux/core";
import { useState } from "react";
import type { ApiError } from "../api/client.ts";
import { useSendReference } from "../api/epics.ts";
import { FormError } from "../epic/FormError.tsx";
import { type Draft, ReferencePicker } from "../epic/ReferencePicker.tsx";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { showToast } from "../ui/toast-store.ts";

export function SendReferences({ epic, onClose }: { epic: Epic; onClose: () => void }) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const send = useSendReference(epic.companyId, epic.key);
  const submit = async () => {
    setError(null);
    let left = drafts;
    try {
      for (const draft of drafts) {
        await send.mutateAsync(draft);
        left = left.filter(({ id }) => id !== draft.id);
        setDrafts(left);
      }
      showToast({ kind: "success", message: "Referência enviada" });
      onClose();
    } catch (failure) {
      setError(failure as ApiError);
    }
  };
  return (
    <Dialog
      title="Enviar referência"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            disabled={drafts.length === 0}
            loading={send.isPending}
            onClick={submit}
          >
            Enviar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-text-muted">
          O Claude lê na próxima vez que você digitar o atalho do épico.
        </p>
        <ReferencePicker
          drafts={drafts}
          onChange={setDrafts}
          failure={error ? (error.message ?? null) : null}
        />
        <FormError error={error} />
      </div>
    </Dialog>
  );
}
