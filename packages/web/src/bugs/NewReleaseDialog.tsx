import {
  type EpicDetail,
  isOpenRelease,
  missingDependencies,
  type ReleaseSummary,
  releaseOf,
  stateLabel,
} from "@flux/core";
import { TriangleAlert } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { useNavigate } from "react-router";
import { useCommand } from "../api/epics.ts";
import { FormError } from "../epic/FormError.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Input } from "../ui/Field.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { releasePath } from "./links.ts";

export function NewReleaseDialog({
  detail,
  releases,
  taskKeys,
  onClose,
}: {
  detail: EpicDetail;
  releases: readonly ReleaseSummary[];
  taskKeys: readonly string[];
  onClose: () => void;
}) {
  const { companyId } = detail.epic;
  const [keys, setKeys] = useState(taskKeys);
  const [title, setTitle] = useState("");
  const [window, setWindow] = useState("");
  const command = useCommand(companyId, { silent: true });
  const navigate = useNavigate();
  const form = useId();
  const bugOf = (key: string) => detail.tasks.find((task) => task.key === key);

  const missing = missingDependencies(detail, keys);
  const missingKeys = [...new Set(missing.map(({ key }) => key))];
  const obstacles = missingKeys.flatMap((key) => {
    const bug = bugOf(key);
    const release = releaseOf(key, releases);
    if (bug?.status !== "done") {
      const status = bug ? `está em "${stateLabel(bug)}"` : "não foi encontrado";
      return [`${key} ${status} e ainda não pode sair.`];
    }
    return release && isOpenRelease(release) ? [`${key} já está no lote ${release.key}.`] : [];
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    command.mutate(
      {
        path: `/empresas/${companyId}/lotes`,
        body: {
          taskKeys: keys,
          ...(title.trim() ? { title: title.trim() } : {}),
          ...(window.trim() ? { window: window.trim() } : {}),
        },
      },
      {
        onSuccess: (reply) =>
          navigate(releasePath(companyId, (reply as { release: { key: string } }).release.key)),
      },
    );
  };

  return (
    <Dialog
      title="Montar lote de publicação"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            type="submit"
            form={form}
            variant="primary"
            disabled={missing.length > 0}
            loading={command.isPending}
          >
            Montar lote
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={submit} className="space-y-5">
        {missing.length > 0 && (
          <div role="alert" className="space-y-3 rounded-md bg-warning-soft p-3 text-warning">
            <div className="flex gap-2">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-semibold">Falta bug de que estes dependem</p>
                <ul>
                  {missing.map(({ bug, key }) => (
                    <li key={`${bug} ${key}`}>
                      {bug} depende de {key}, que não está no lote nem em produção.
                    </li>
                  ))}
                  {obstacles.map((text) => (
                    <li key={text} className="font-medium">
                      {text}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {obstacles.length === 0 ? (
              <Button onClick={() => setKeys([...keys, ...missingKeys])}>
                Incluir também {missingKeys.join(", ")}
              </Button>
            ) : (
              <p>Volte e tire da seleção quem depende dele.</p>
            )}
          </div>
        )}
        <ul
          aria-label="Bugs do lote"
          className="divide-y divide-border rounded-md border border-border"
        >
          {keys.map((key) => (
            <li key={key} className="px-3 py-2">
              <span className="font-mono text-text-muted">{key}</span> {bugOf(key)?.title}
            </li>
          ))}
        </ul>
        <Field label="Título" optional>
          <Input value={title} onChange={({ target }) => setTitle(target.value)} />
        </Field>
        <Field label="Janela" optional hint="Quando a subida deve acontecer.">
          <Input
            value={window}
            onChange={({ target }) => setWindow(target.value)}
            placeholder="Quinta, das 20h às 22h"
          />
        </Field>
        <FormError error={command.error} />
      </form>
    </Dialog>
  );
}
