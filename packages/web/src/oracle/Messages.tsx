import {
  epicFromOracle,
  type OracleDetail,
  type OracleMessage,
  type OracleStatus,
  readOracleVerdict,
} from "@flux/core";
import { CircleAlert, CirclePause, Copy, Paperclip, Rocket, RotateCcw } from "lucide-react";
import { useState } from "react";
import { attachmentUrl } from "../api/oracle.ts";
import { cx } from "../lib/class-names.ts";
import { plural } from "../lib/format.ts";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { useCopy } from "../ui/use-copy.ts";
import { AnswerText } from "./AnswerText.tsx";
import { formatElapsed } from "./elapsed.ts";
import { VerdictMark } from "./Verdict.tsx";

const LONG_QUESTION = 700;

export function Question({
  companyId,
  message: { id, conversationId, text, attachments },
}: {
  companyId: string;
  message: OracleMessage;
}) {
  const [isOpen, setOpen] = useState(text.length <= LONG_QUESTION);
  return (
    <section
      id={`pergunta-${id}`}
      aria-label="Sua mensagem"
      className="scroll-mt-4 rounded-lg bg-surface-sunken px-5 py-4"
    >
      <p className={cx("leading-6 whitespace-pre-line wrap-anywhere", !isOpen && "line-clamp-5")}>
        {text}
      </p>
      {!isOpen && (
        <Button variant="quiet" className="mt-1 -ml-3" onClick={() => setOpen(true)}>
          Mostrar tudo
        </Button>
      )}
      {attachments.length > 0 && (
        <ul aria-label="Anexos" className="mt-3 flex flex-wrap gap-2">
          {attachments.map((name) => (
            <li key={name}>
              <a
                href={attachmentUrl(companyId, conversationId, name)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-xs items-center gap-1.5 rounded-md border border-border bg-surface-raised px-2 py-1 hover:bg-surface"
              >
                <Paperclip aria-hidden className="size-4 shrink-0 text-text-muted" />
                <span className="truncate">{name}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Answer({
  companyId,
  title,
  message: { id, conversationId, text, durationMs, filesRead },
}: {
  companyId: string;
  title: string;
  message: OracleMessage;
}) {
  const { verdict, body } = readOracleVerdict(text);
  const { isCopied, copy } = useCopy("selecione o texto e copie.");
  const link = `/${companyId}/oraculo/${conversationId}`;
  const spent = [
    filesRead ? `Leu ${plural(filesRead, "arquivo", "arquivos")}` : "Respondeu",
    durationMs === null ? "" : `em ${formatElapsed(durationMs)}`,
  ];
  return (
    <article aria-label="Resposta do Oráculo">
      {verdict && (
        <div className="mb-5">
          <VerdictMark verdict={verdict} isLarge />
        </div>
      )}
      <AnswerText companyId={companyId} name={`r${id}`} text={body} hasContents />
      <footer className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <p className="grow text-text-muted">{spent.join(" ")}</p>
        <Button icon={Copy} onClick={() => void copy(text)}>
          {isCopied ? "Copiada" : "Copiar resposta"}
        </Button>
        <ButtonLink
          icon={Rocket}
          to={`/${companyId}/epicos/novo`}
          state={epicFromOracle(text, { title, link })}
          title="Abre o novo épico já preenchido. Você revisa antes de criar."
        >
          Virar épico
        </ButtonLink>
      </footer>
    </article>
  );
}

const PAUSES: Partial<Record<OracleStatus, { title: string; text: string }>> = {
  parada: {
    title: "Você parou esta análise.",
    text: "Envie a pergunta de novo ou escreva outra mensagem para continuar.",
  },
  interrompida: {
    title: "O painel foi reiniciado durante a análise.",
    text: "A conversa está guardada. Envie a pergunta de novo para continuar.",
  },
};

export function Ending({
  conversation: { status, failure },
  isSending,
  onRepeat,
}: {
  conversation: OracleDetail["conversation"];
  isSending: boolean;
  onRepeat: () => void;
}) {
  const pause = failure
    ? { title: failure.message, text: `Próximo: ${failure.next}` }
    : PAUSES[status];
  if (!pause) return null;
  const Icon = failure ? CircleAlert : CirclePause;
  return (
    <section
      role={failure ? "alert" : "status"}
      className={cx(
        "flex flex-wrap items-start gap-x-4 gap-y-3 rounded-lg border px-5 py-4",
        failure ? "border-danger/25 bg-danger-soft" : "border-border bg-surface-raised",
      )}
    >
      <Icon
        aria-hidden
        className={cx("mt-0.5 size-5 shrink-0", failure ? "text-danger" : "text-text-muted")}
      />
      <div className="min-w-0 grow basis-80 wrap-anywhere">
        <p className={cx("font-semibold", failure && "text-danger")}>{pause.title}</p>
        <p className="mt-0.5">{pause.text}</p>
      </div>
      <Button icon={RotateCcw} loading={isSending} onClick={onRepeat}>
        Enviar de novo
      </Button>
    </section>
  );
}
