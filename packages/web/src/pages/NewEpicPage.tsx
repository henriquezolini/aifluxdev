import { type EpicFromOracle, TRACK_LABELS, TRACKS, type Track } from "@flux/core";
import { type FormEvent, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useCreateEpic } from "../api/epics.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { FormError } from "../epic/FormError.tsx";
import { type Draft, ReferencePicker } from "../epic/ReferencePicker.tsx";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { CARD, Page } from "../shell/Page.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, Input, Select, Textarea } from "../ui/Field.tsx";
import { showToast } from "../ui/toast-store.ts";

const TRACK_HINTS: Record<Track, string> = {
  completa: "Com revisão do plano, PRs e subida.",
  simples: "Com revisão do plano, sem PR nem subida.",
};

export function NewEpicPage() {
  const { id, name, track: usual } = useCurrentCompany();
  const navigate = useNavigate();
  const create = useCreateEpic(id);
  const form = useRef<HTMLFormElement>(null);
  const filled = useLocation().state as EpicFromOracle | null;
  const [title, setTitle] = useState(filled?.title ?? "");
  const [objective, setObjective] = useState(filled?.objective ?? "");
  const [code, setCode] = useState("");
  const [track, setTrack] = useState<Track>(usual);
  const [files, setFiles] = useState<Draft[]>([]);
  const [isPreview, setPreview] = useState(false);
  const [isChecked, setChecked] = useState(false);
  const errors = {
    title: isChecked && !title.trim() && "Dê um título ao épico.",
    objective: isChecked && !objective.trim() && "Escreva o que você quer.",
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!title.trim() || !objective.trim()) {
      setPreview(false);
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
      return;
    }
    const { epic } = await create.mutateAsync({
      epic: { title, objective, code: code.trim() || null, track },
      files,
    });
    showToast({ kind: "success", message: `${epic.key} criado` });
    navigate(`/${id}/epicos/${epic.key}`);
  };

  return (
    <Page title="Novo épico" crumbs={[{ label: name, to: `/${id}` }]}>
      <form ref={form} noValidate onSubmit={(event) => void submit(event).catch(() => {})}>
        <div className={`${CARD} space-y-6 p-6`}>
          <Field label="Título" error={errors.title}>
            <Input value={title} onChange={({ target }) => setTitle(target.value)} />
          </Field>
          <div>
            {isPreview ? (
              <section aria-label="Como vai ficar">
                <h2 className="font-semibold">O que você quer</h2>
                <div className="mt-2 min-h-40 rounded-md border border-border bg-surface p-4">
                  <FormattedText text={objective || "Nada escrito ainda."} keepsLines />
                </div>
              </section>
            ) : (
              <Field
                label="O que você quer"
                hint="O objetivo, por que agora, o que não pode quebrar e o que já foi combinado."
                error={errors.objective}
              >
                <Textarea
                  height="min-h-40 max-h-120"
                  value={objective}
                  onChange={({ target }) => setObjective(target.value)}
                />
              </Field>
            )}
            <Button variant="quiet" className="mt-1 -ml-3" onClick={() => setPreview(!isPreview)}>
              {isPreview ? "Voltar a escrever" : "Ver como fica"}
            </Button>
          </div>
          <section aria-label="Referências">
            <h2 className="font-semibold">
              Referências <span className="font-normal text-text-muted">(opcional)</span>
            </h2>
            <p className="mt-0.5 mb-3 text-text-muted">
              Telas, planilhas ou textos que ajudem o Claude a entender o pedido.
            </p>
            <ReferencePicker
              drafts={files}
              onChange={setFiles}
              failure={create.error?.message ?? null}
            />
          </section>
          <div className="grid items-start gap-6 border-t border-border pt-6 sm:grid-cols-2">
            <Field label="Código externo" optional hint="O número da tarefa em outro sistema.">
              <Input mono value={code} onChange={({ target }) => setCode(target.value)} />
            </Field>
            <Field label="Trilha" hint={TRACK_HINTS[track]}>
              <Select value={track} onChange={({ target }) => setTrack(target.value as Track)}>
                {TRACKS.map((option) => (
                  <option key={option} value={option}>
                    {TRACK_LABELS[option]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
        <div className="sticky bottom-0 -mx-1 mt-6 space-y-3 border-t border-border bg-surface px-1 py-4">
          <FormError error={create.error} />
          <div className="flex items-center justify-end gap-3">
            <p className="grow text-text-muted">Depois de criar, o Claude escreve o plano.</p>
            <Button type="submit" variant="primary" loading={create.isPending}>
              Criar épico
            </Button>
          </div>
        </div>
      </form>
    </Page>
  );
}
