import { ORACLE_LEADS, type OracleSummary } from "@flux/core";
import { GitCompareArrows, Lightbulb, type LucideIcon, Route, Waypoints } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAskOracle, useOracleList } from "../api/oracle.ts";
import { Composer } from "../oracle/Composer.tsx";
import { ReadOnlyNote } from "../oracle/ReadOnlyNote.tsx";
import { StatusMark, VerdictMark } from "../oracle/Verdict.tsx";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { CARD, Page } from "../shell/Page.tsx";
import { RelativeTime } from "../ui/RelativeTime.tsx";

const STARTS: { label: string; hint: string; icon: LucideIcon; text: string }[] = [
  {
    label: "Validar uma ideia",
    hint: "Se vale a pena e o que ajustar",
    icon: Lightbulb,
    text: `${ORACLE_LEADS.ideia} \n\nO problema que ela resolve: \nO que não pode quebrar: `,
  },
  {
    label: "Medir o impacto de uma mudança",
    hint: "O que muda em cada projeto",
    icon: Waypoints,
    text: `${ORACLE_LEADS.mudanca} \n\nO que muda em cada projeto, quem depende disso hoje e qual é a ordem segura de entrega?`,
  },
  {
    label: "Entender como funciona",
    hint: "O caminho da tela até o banco",
    icon: Route,
    text: `${ORACLE_LEADS.funcionamento} \n\nMostre o caminho completo, da tela até o banco, e quem mais usa.`,
  },
  {
    label: "Comparar caminhos",
    hint: "Prós, contras e uma recomendação",
    icon: GitCompareArrows,
    text: `${ORACLE_LEADS.comparacao} \n\nCompare os caminhos possíveis, inclusive não fazer, e recomende um.`,
  },
];

function ConversationRow({ companyId, item }: { companyId: string; item: OracleSummary }) {
  const { id, title, status, verdict, updatedAt } = item;
  return (
    <li>
      <Link
        to={`/${companyId}/oraculo/${id}`}
        className="flex items-center gap-4 px-5 py-3 -outline-offset-2 hover:bg-surface"
      >
        <span className="min-w-0 grow truncate font-medium">{title}</span>
        <StatusMark status={status} />
        {verdict && <VerdictMark verdict={verdict} />}
        <span className="w-24 shrink-0 text-right text-xs text-text-muted">
          <RelativeTime at={updatedAt} />
        </span>
      </Link>
    </li>
  );
}

export function OraclePage() {
  const { id, name } = useCurrentCompany();
  const navigate = useNavigate();
  const { data: conversations = [] } = useOracleList(id);
  const ask = useAskOracle(id);
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);

  const start = (template: string) => {
    setText(template);
    requestAnimationFrame(() => {
      const end = template.indexOf(": ") + 2;
      field.current?.focus();
      field.current?.setSelectionRange(end, end);
    });
  };

  return (
    <Page title="Oráculo" live>
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">O que você quer analisar?</h2>
        <p className="mt-1 mb-5 text-text-muted">
          Uma ideia, uma mudança ou uma dúvida. O Oráculo lê os projetos da {name} e responde como
          um arquiteto de software, com a evidência no código.
        </p>
        <Composer
          label="Pergunta"
          placeholder="Descreva a ideia ou cole um texto. Quanto mais contexto, melhor o parecer."
          text={text}
          onText={setText}
          field={field}
          isLarge
          isSending={ask.isPending}
          onSend={async (message) => {
            const { conversation } = await ask.mutateAsync(message);
            navigate(`/${id}/oraculo/${conversation.id}`);
          }}
          below={<ReadOnlyNote />}
        />
        <ul
          aria-label="Sugestões de início"
          className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          {STARTS.map(({ label, hint, icon: Icon, text: template }) => (
            <li key={label}>
              <button
                type="button"
                onClick={() => start(template)}
                className="flex h-full w-full items-start gap-3 rounded-lg border border-border bg-surface-raised p-3 text-left hover:border-border-strong hover:bg-surface"
              >
                <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />
                <span>
                  <span className="block font-medium">{label}</span>
                  <span className="block text-xs text-text-muted">{hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {conversations.length > 0 && (
          <section aria-label="Conversas anteriores" className="mt-10">
            <h2 className="mb-3 text-base font-semibold">Conversas anteriores</h2>
            <ul className={`${CARD} divide-y divide-border overflow-hidden`}>
              {conversations.map((item) => (
                <ConversationRow key={item.id} companyId={id} item={item} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </Page>
  );
}
