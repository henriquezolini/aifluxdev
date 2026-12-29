import {
  COMMENT_RESULT_LABELS,
  type CommentDecision,
  commentsToReview,
  type EpicDetail,
  type FoundComment,
  isAwaitingBugChoice,
  type Task,
} from "@flux/core";
import { useId, useState } from "react";
import { useCommand } from "../api/epics.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { cx } from "../lib/class-names.ts";
import { plural } from "../lib/format.ts";
import { Button } from "../ui/Button.tsx";
import { Field, Textarea } from "../ui/Field.tsx";
import { Key } from "../ui/Key.tsx";
import { FullDialog } from "../ui/Overlay.tsx";
import { showToast } from "../ui/toast-store.ts";
import { FormError } from "./FormError.tsx";

type Choice = {
  action: CommentDecision["action"];
  reply: string;
  note: string;
};
type BugChoice = "agora" | "depois";
type Conclusion = { published: number; failed: number; returned: boolean };

const ACTIONS: readonly { value: Choice["action"]; label: string }[] = [
  { value: "responder", label: "Responder" },
  { value: "nao_responder", label: "Não responder" },
  { value: "reanalisar", label: "Pedir outra análise" },
];
const BUG_CHOICES: readonly { value: BugChoice; label: string }[] = [
  { value: "agora", label: "Corrigir agora" },
  { value: "depois", label: "Deixar para depois" },
];

function Options<Value extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly { value: Value; label: string }[];
  value: Value | undefined;
  onChange: (value: Value) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="font-semibold">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <input
              type="radio"
              name={name}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="size-4 accent-accent"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function CommentCard({
  found: { pr, comment },
  bug,
  asksForBug,
  bugChoice,
  choice,
  isIncomplete,
  onChange,
  onBugChange,
}: {
  found: FoundComment;
  bug: Task | undefined;
  asksForBug: boolean;
  bugChoice: BugChoice | undefined;
  choice: Choice;
  isIncomplete: boolean;
  onChange: (patch: Partial<Choice>) => void;
  onBugChange: (choice: BugChoice) => void;
}) {
  const { id, author, path, line, body, url, analysis } = comment;
  if (!analysis) return null;
  const waitsForFix = asksForBug && bugChoice === "agora" && choice.action === "responder";
  const place = path && `${path}${line === null ? "" : `:${line}`}`;
  return (
    <li data-comment={id} className="rounded-md border border-border-strong">
      <div className="space-y-2 rounded-t-md bg-surface px-4 py-3">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-semibold">{author}</span>
          <span className="text-text-muted">
            {pr.repo}
            {pr.number !== null && ` #${pr.number}`}
          </span>
          {place && <span className="font-mono wrap-anywhere text-text-muted">{place}</span>}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-accent hover:underline"
          >
            Ver no GitHub
          </a>
        </p>
        <FormattedText text={body} keepsLines opensAside />
      </div>
      <div className="space-y-5 border-t border-border px-4 py-4">
        {analysis.status === "publicar" && (
          <p className="text-warning">
            Você já aprovou esta resposta, mas ela não chegou ao GitHub. Conclua de novo para tentar
            outra vez.
          </p>
        )}
        <div className="space-y-1">
          <p
            className={cx("font-semibold", analysis.result === "procede" ? "text-warning" : "")}
          >{`Claude: ${COMMENT_RESULT_LABELS[analysis.result].toLowerCase()}`}</p>
          <p className="max-w-prose whitespace-pre-line">{analysis.reason}</p>
          {bug && (
            <p>
              <Key>{bug.key}</Key> {bug.title}
            </p>
          )}
        </div>
        <Options
          legend="O que fazer com o comentário"
          options={ACTIONS}
          value={choice.action}
          onChange={(action) => onChange({ action })}
        />
        {asksForBug && choice.action !== "reanalisar" && (
          <div className="space-y-2">
            <Options
              legend={`O que fazer com ${bug?.key}`}
              options={BUG_CHOICES}
              value={bugChoice}
              onChange={onBugChange}
            />
            {isIncomplete && !bugChoice && (
              <p role="alert" className="text-danger">
                Escolha uma das opções.
              </p>
            )}
          </div>
        )}
        {waitsForFix && (
          <p className="max-w-prose text-text-muted">
            A resposta espera a correção. Quando ela estiver no PR, o Claude escreve o texto final e
            você aprova aqui.
          </p>
        )}
        {choice.action === "responder" && !waitsForFix && (
          <Field
            label="Resposta"
            hint="É este texto que vai para o GitHub. Você pode mudar."
            error={isIncomplete && !choice.reply.trim() && "Escreva a resposta."}
          >
            <Textarea
              height="min-h-24 max-h-72"
              value={choice.reply}
              onChange={({ target }) => onChange({ reply: target.value })}
            />
          </Field>
        )}
        {choice.action === "reanalisar" && (
          <Field
            label="O que o Claude deve rever"
            error={isIncomplete && !choice.note.trim() && "Escreva o que rever."}
          >
            <Textarea
              height="min-h-20 max-h-72"
              value={choice.note}
              onChange={({ target }) => onChange({ note: target.value })}
            />
          </Field>
        )}
      </div>
    </li>
  );
}

function toastFor({ published, returned }: Conclusion): string {
  const sent =
    published > 0 ? [plural(published, "resposta publicada", "respostas publicadas")] : [];
  return [...sent, returned ? "o épico voltou para Executar" : "decisões gravadas"].join(", ");
}

export function CommentsReview({ detail, onClose }: { detail: EpicDetail; onClose: () => void }) {
  const { epic, tasks, pullRequests } = detail;
  const command = useCommand(epic.companyId, { silent: true });
  const [choices, setChoices] = useState<Record<string, Partial<Choice>>>({});
  const [bugChoices, setBugChoices] = useState<Record<string, BugChoice>>({});
  const [isIncomplete, setIncomplete] = useState(false);
  const [failed, setFailed] = useState(0);
  const items = commentsToReview(pullRequests).map((found) => {
    const { comment } = found;
    const { analysis } = comment;
    const bug = tasks.find(({ key }) => key === analysis?.bugKey);
    const choice: Choice = {
      action: analysis?.result === "sem_resposta" ? "nao_responder" : "responder",
      reply: analysis?.reply ?? "",
      note: "",
      ...choices[comment.id],
    };
    const asksForBug = isAwaitingBugChoice(comment, bug, epic.key);
    const bugChoice = bug && bugChoices[bug.key];
    const isDone =
      choice.action === "reanalisar"
        ? choice.note.trim() !== ""
        : (!asksForBug || bugChoice !== undefined) &&
          (choice.action === "nao_responder" || choice.reply.trim() !== "");
    return { found, bug, choice, asksForBug, bugChoice, isDone };
  });
  const sending = items.filter(
    ({ choice, asksForBug, bugChoice }) =>
      choice.action === "responder" && !(asksForBug && bugChoice === "agora"),
  ).length;
  const returns =
    (epic.phase === "publicar" || epic.phase === "subir") &&
    items.some(
      ({ asksForBug, bugChoice, choice }) =>
        asksForBug && bugChoice === "agora" && choice.action !== "reanalisar",
    );

  const conclude = async () => {
    if (items.some(({ isDone }) => !isDone)) return setIncomplete(true);
    const decisions = items.map(
      ({ found, choice, asksForBug, bugChoice }): CommentDecision => ({
        id: found.comment.id,
        action: choice.action,
        ...(choice.action === "responder" ? { reply: choice.reply } : {}),
        ...(choice.action === "reanalisar" ? { note: choice.note } : {}),
        ...(asksForBug && bugChoice && choice.action !== "reanalisar" ? { bug: bugChoice } : {}),
      }),
    );
    const reply = (await command.mutateAsync({
      path: `/epicos/${epic.key}/comentarios/concluir`,
      body: { decisions },
    })) as Conclusion;
    setIncomplete(false);
    setFailed(reply.failed);
    if (reply.failed > 0) return;
    showToast({ kind: "success", message: toastFor(reply) });
    onClose();
  };

  return (
    <FullDialog
      title="Revisar comentários dos PRs"
      onClose={onClose}
      footer={
        <>
          {items.length > 0 && (
            <p className="mr-auto text-text-muted">
              {sending > 0
                ? `${plural(sending, "resposta será publicada", "respostas serão publicadas")} no GitHub.`
                : "Nada será publicado no GitHub agora."}
              {returns && " O épico volta para Executar."}
            </p>
          )}
          <Button onClick={onClose}>{items.length > 0 ? "Decidir depois" : "Fechar"}</Button>
          {items.length > 0 && (
            <Button
              variant="primary"
              loading={command.isPending}
              onClick={() => void conclude().catch(() => {})}
            >
              {sending > 0 ? "Concluir e publicar" : "Concluir"}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        <FormError error={command.error} />
        {failed > 0 && (
          <p role="alert" className="rounded-md bg-warning-soft p-3 text-warning">
            {plural(failed, "resposta não foi publicada", "respostas não foram publicadas")}.
            Confira a conta do GitHub em Configuração e conclua de novo. O resto já está gravado.
          </p>
        )}
        {items.length === 0 && <p>Nenhum comentário espera a sua decisão.</p>}
        <ul className="space-y-5">
          {items.map((item) => (
            <CommentCard
              key={item.found.comment.id}
              {...item}
              isIncomplete={isIncomplete && !item.isDone}
              onChange={(patch) =>
                setChoices((current) => ({
                  ...current,
                  [item.found.comment.id]: { ...current[item.found.comment.id], ...patch },
                }))
              }
              onBugChange={(chosen) => {
                const key = item.bug?.key;
                if (key) setBugChoices((current) => ({ ...current, [key]: chosen }));
              }}
            />
          ))}
        </ul>
      </div>
    </FullDialog>
  );
}
