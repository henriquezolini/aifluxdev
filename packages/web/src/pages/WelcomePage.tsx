import { Plus } from "lucide-react";
import { CARD, Page } from "../shell/Page.tsx";
import { ActorBadge } from "../ui/Badge.tsx";
import { ButtonLink } from "../ui/Button.tsx";

const TURNS = [
  { turn: "voce", text: "Você lê, decide e aprova aqui no painel." },
  { turn: "claude_trabalhando", text: "O Claude está com a tarefa. Não há nada a fazer." },
  { turn: "claude_parado", text: "O painel mostra o atalho para digitar no Claude Code." },
] as const;

export function WelcomePage() {
  return (
    <Page title="Boas-vindas">
      <div className="py-8 text-center">
        <h2 className="text-3xl font-semibold tracking-tight">Saiba sempre de quem é a vez</h2>
        <p className="mx-auto mt-4 max-w-prose text-base text-text-muted">
          Cada épico feito com o Claude Code aparece aqui com o próximo passo e quem age. Comece
          pela empresa: a pasta que tem os repositórios.
        </p>
        <ButtonLink to="/empresas/nova" variant="primary" icon={Plus} className="mt-8">
          Cadastrar empresa
        </ButtonLink>
      </div>
      <dl className={`${CARD} mt-8 divide-y divide-border`}>
        {TURNS.map(({ turn, text }) => (
          <div key={turn} className="grid gap-x-6 gap-y-1 px-6 py-4 sm:grid-cols-[11rem_1fr]">
            <dt>
              <ActorBadge turn={turn} />
            </dt>
            <dd className="text-text-muted">{text}</dd>
          </div>
        ))}
      </dl>
    </Page>
  );
}
