import {
  type Action,
  type CycleColumn,
  epicPath,
  epicReturns,
  findCommands,
  globalBugCycle,
  type PathStep,
  PHASES_COMPLETA,
  phasesOf,
  type ReferenceItem,
  SHORTCUTS,
  TRACK_LABELS,
  TRACKS,
  type Track,
  taskCycle,
} from "@flux/core";
import { CornerUpLeft, Search } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { cx } from "../lib/class-names.ts";
import { CARD, Page, Sheet } from "../shell/Page.tsx";
import { ActorBadge, Badge, SituationBadge } from "../ui/Badge.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Input } from "../ui/Field.tsx";

const ACTORS = {
  voce: { turn: "voce", name: "Você" },
  claude: { turn: "claude_trabalhando", name: "Claude" },
  terceiros: { turn: "terceiros", name: "Terceiros" },
} as const;

const CODE = "font-mono text-text-muted";

function Who({ actor }: { actor: Action["actor"] }) {
  const { turn, name } = ACTORS[actor];
  return <ActorBadge turn={turn}>{name}</ActorBadge>;
}

function Step({ step }: { step: PathStep }) {
  return (
    <li
      className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-x-3 py-1"
      data-code={step.code}
    >
      <Who actor={step.actor} />
      <span className="flex flex-wrap items-baseline gap-x-3">
        <span className={step.actor === "voce" ? "font-semibold" : undefined}>{step.label}</span>
        {step.command && <code className={CODE}>{step.command}</code>}
        {step.newConversation && <Badge>conversa nova</Badge>}
        {step.condition && <span className="text-text-muted">{step.condition}</span>}
      </span>
    </li>
  );
}

export function EpicPath({ phases }: { phases: readonly string[] }) {
  return (
    <>
      <ol
        aria-label="Fases do épico"
        className="mt-5 divide-y divide-border border-y border-border"
      >
        {epicPath(phases).map(({ phase, label, steps }, index) => (
          <li key={phase} data-phase={phase} className="grid gap-x-6 py-3 md:grid-cols-[10rem_1fr]">
            <h3 className="flex items-center gap-2.5 self-start py-1 font-semibold">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-xs">
                {index + 1}
              </span>
              {label}
            </h3>
            <ul>
              {steps.map((step) => (
                <Step key={step.code} step={step} />
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <ul aria-label="Voltas" className="mt-4 space-y-2">
        {epicReturns(phases).map(({ from, to, actor, text }) => (
          <li key={text} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Who actor={actor} />
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CornerUpLeft aria-hidden className="size-4 self-center" />
              de {from.join(" ou ")} para {to}
            </span>
            <span className="min-w-0">{text}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function PathSheet() {
  const [track, setTrack] = useState<Track>("completa");
  const name = useId();
  return (
    <Sheet
      id="caminho"
      title="O caminho de um épico"
      intro="Cada fase, quem age e o que faz: o atalho no Claude Code ou o botão aqui no painel."
    >
      <fieldset className="flex flex-wrap gap-x-5 gap-y-1">
        <legend className="sr-only">Trilha</legend>
        {TRACKS.map((option) => (
          <label key={option} className="flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="radio"
              name={name}
              checked={track === option}
              onChange={() => setTrack(option)}
              className="size-4 accent-accent"
            />
            Trilha {TRACK_LABELS[option].toLowerCase()}
          </label>
        ))}
      </fieldset>
      <EpicPath phases={phasesOf(track)} />
    </Sheet>
  );
}

function TaskColumn({ column }: { column: CycleColumn }) {
  return (
    <li className="grid gap-x-6 py-3 sm:grid-cols-[13rem_1fr]">
      <span className="py-0.5">
        <SituationBadge situation={column.situation} epic={{ kind: "normal", track: "completa" }} />
      </span>
      <ul className="space-y-1">
        {column.moves.map(({ actor, how, newConversation }) => (
          <li key={how} className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-x-3">
            <Who actor={actor} />
            <span className="flex flex-wrap items-baseline gap-x-3">
              {actor === "voce" ? (
                <span className="font-semibold">{how}</span>
              ) : (
                <code className={cx(CODE, "wrap-break-word")}>{how}</code>
              )}
              {newConversation && <Badge>conversa nova</Badge>}
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

const isPhase = ({ name }: ReferenceItem) => (PHASES_COMPLETA as readonly string[]).includes(name);

function ShortcutCard({
  id,
  example,
  usage,
  children,
}: {
  id: string;
  example: ReactNode;
  usage: string;
  children: ReactNode;
}) {
  return (
    <li id={`atalho-${id}`} className="grid scroll-mt-24 gap-x-8 gap-y-3 py-5 xl:grid-cols-2">
      <div>
        <h3 className="font-mono font-semibold wrap-break-word">{usage}</h3>
        <div className="mt-1 max-w-prose space-y-1">{children}</div>
      </div>
      <div className="flex flex-wrap items-start gap-2">{example}</div>
    </li>
  );
}

function ShortcutsSheet() {
  const phases = SHORTCUTS.filter(isPhase);
  return (
    <Sheet id="atalhos" title="Os atalhos que você digita no Claude Code">
      <ol className="list-decimal space-y-1 pl-5 text-text-muted">
        <li>Abra o Claude Code na pasta da empresa.</li>
        <li>Digite o atalho.</li>
        <li>Para conferir, use sempre uma conversa nova.</li>
      </ol>
      <ul aria-label="Atalhos" className="mt-4 divide-y divide-border border-t border-border">
        {SHORTCUTS.filter((item) => !isPhase(item)).map(
          ({ name, usage, summary, when, example }) => (
            <ShortcutCard
              key={name}
              id={name}
              usage={usage}
              example={<CommandLine command={example} />}
            >
              <p>{when}</p>
              <p className="text-text-muted">{summary}</p>
            </ShortcutCard>
          ),
        )}
        <ShortcutCard
          id="fases"
          usage="/flux:fase [EP-n]"
          example={phases.map(({ name, example }) => <CommandLine key={name} command={example} />)}
        >
          <p>Para forçar uma fase específica. No dia a dia, /flux:seguir basta.</p>
        </ShortcutCard>
      </ul>
    </Sheet>
  );
}

const DUTIES = [
  {
    actor: "voce",
    title: "Você, na tela",
    items: [
      "Aprovar, devolver e descartar",
      "Responder pendências",
      "Escolher os bugs a corrigir agora",
      "Marcar os passos de subida",
      "Encerrar o épico",
    ],
  },
  {
    actor: "claude",
    title: "O Claude, pelo flux",
    items: [
      "Criar e assumir tarefas",
      "Marcar critérios com evidência e entregar",
      "Bloquear, quando algo impede",
      "Conferir o que outra conversa fez",
      "Registrar bugs e PRs",
    ],
  },
] as const;

function DutiesSheet() {
  return (
    <Sheet id="quem-faz" title="Quem faz o quê">
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        {DUTIES.map(({ actor, title, items }) => (
          <div key={actor}>
            <h3>
              <ActorBadge turn={ACTORS[actor].turn}>{title}</ActorBadge>
            </h3>
            <ul className="mt-3 list-disc space-y-1 pl-5">
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-6 text-text-muted">
        Você não digita comandos flux. Eles estão abaixo só para consulta.
      </p>
    </Sheet>
  );
}

function CommandsSheet() {
  const [query, setQuery] = useState("");
  const groups = findCommands(query);
  return (
    <section id="comandos" className={cx(CARD, "scroll-mt-24")}>
      <details>
        <summary className="rounded-lg px-6 py-5 text-base font-semibold -outline-offset-2">
          Comandos flux, para consulta
        </summary>
        <div className="px-6 pb-6">
          <div className="relative max-w-md">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-2.5 left-3 size-4 text-text-muted"
            />
            <Input
              type="search"
              aria-label="Buscar comando"
              placeholder="entregar"
              className="pl-9"
              value={query}
              onChange={({ target }) => setQuery(target.value)}
            />
          </div>
          {groups.length === 0 && (
            <p role="status" className="mt-4">
              Nenhum comando com "{query}". Tente outra palavra.
            </p>
          )}
          {groups.map(({ title, commands }) => (
            <section key={title} className="mt-6">
              <h3 className="font-semibold">{title}</h3>
              <dl className="mt-2 divide-y divide-border border-t border-border">
                {commands.map(({ name, usage, summary }) => (
                  <div
                    key={name}
                    className="grid gap-x-8 gap-y-0.5 py-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
                  >
                    <dt className="font-mono wrap-break-word">{usage}</dt>
                    <dd className="text-text-muted">{summary}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </details>
    </section>
  );
}

const LIMITS = [
  "A identidade da conversa não é autenticada: uma conversa que troque FLUX_SESSION passa por outra.",
  "Ao parar com tarefa em andamento, o Claude é cobrado uma vez e depois liberado.",
  "Arquivo editado por comando Bash não passa pelo bloqueio de edição. Na conferência, branch alterada impede o veredito positivo.",
  "O painel é local e sem login: um programa desta máquina consegue ler o acesso da tela.",
] as const;

const CONTENTS = [
  ["caminho", "O caminho de um épico"],
  ["tarefa", "O ciclo de uma tarefa"],
  ["bug-global", "O ciclo de um bug global"],
  ["atalhos", "Os atalhos"],
  ["quem-faz", "Quem faz o quê"],
  ["comandos", "Comandos flux"],
  ["limites", "Limites"],
] as const;

function Contents() {
  return (
    <nav aria-label="Nesta página" className="sticky top-24 hidden xl:block">
      <h2 className="font-semibold">Nesta página</h2>
      <ul className="mt-3 space-y-1 border-l border-border">
        {CONTENTS.map(([id, label]) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className="-ml-px block border-l border-transparent py-1 pl-4 text-text-muted hover:border-border-strong hover:text-text"
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function HowToPage() {
  return (
    <Page title="Como usar">
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_13rem]">
        <div className="min-w-0 space-y-6">
          <PathSheet />
          <Sheet
            id="tarefa"
            title="O ciclo de uma tarefa"
            intro="As colunas do quadro e quem leva a tarefa até cada uma. Aprovar não sobe nada: no épico, tudo sobe junto. Na trilha simples, sem PR nem deploy, a tarefa aprovada vai direto para Concluído."
          >
            <ol className="divide-y divide-border">
              {taskCycle().map((column) => (
                <TaskColumn key={column.situation} column={column} />
              ))}
            </ol>
          </Sheet>
          <Sheet
            id="bug-global"
            title="O ciclo de um bug global"
            intro="Da sua escolha até o lote de publicação encerrado."
          >
            <ol>
              {globalBugCycle().map((step) => (
                <Step key={step.code} step={step} />
              ))}
            </ol>
          </Sheet>
          <ShortcutsSheet />
          <DutiesSheet />
          <CommandsSheet />
          <Sheet id="limites" title="Limites" intro="O que o painel não garante.">
            <ul className="max-w-prose list-disc space-y-1 pl-5">
              {LIMITS.map((limit) => (
                <li key={limit}>{limit}</li>
              ))}
            </ul>
          </Sheet>
        </div>
        <Contents />
      </div>
    </Page>
  );
}
