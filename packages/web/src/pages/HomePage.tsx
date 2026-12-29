import {
  type Action,
  actionLabel,
  type Epic,
  type EpicSummary,
  GLOBAL_EPIC_KEY,
  type HomeReport,
  type Pendency,
  SESSION_ROLE_NAMES,
  type Turn,
} from "@flux/core";
import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import { useBugSummary } from "../api/bugs.ts";
import { useHome } from "../api/epics.ts";
import { useRecentlyChanged } from "../api/live.tsx";
import { useEpics, useTools } from "../api/queries.ts";
import { bugActionLink, bugLink, bugsPath } from "../bugs/links.ts";
import { hasActivePlugin, PluginStatus } from "../companies/ToolStatus.tsx";
import { countText } from "../epic/Aside.tsx";
import { LastSignal } from "../epic/LastSignal.tsx";
import { answerLabel, holdsText, PendencyDialog } from "../epic/PendencyDialog.tsx";
import { taskLink } from "../epic/Progress.tsx";
import { requestCommand } from "../epic/RequestDialog.tsx";
import { cx } from "../lib/class-names.ts";
import { formatDateTime, plural, withoutMarks } from "../lib/format.ts";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { CARD, Disclosure, Page } from "../shell/Page.tsx";
import { TurnMark } from "../ui/Badge.tsx";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Key } from "../ui/Key.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { RelativeTime } from "../ui/RelativeTime.tsx";

const quoted = (path: string) => `'${path.replaceAll("'", "'\\''")}'`;

function StartStep({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4 px-6 py-5">
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent"
      >
        {n}
      </span>
      <div className="min-w-0 space-y-2">
        <h3 className="pt-1 font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  );
}

function FirstEpic() {
  const { id, rootPath } = useCurrentCompany();
  const { data: tools } = useTools(id);
  const isBlocked = tools !== undefined && !hasActivePlugin(tools);
  const plugin = (
    <section
      aria-label="Plugin do Claude Code"
      className={cx(
        "rounded-lg border px-6 py-5",
        isBlocked
          ? "border-warning/25 bg-warning-soft"
          : "border-border bg-surface-raised shadow-sm",
      )}
    >
      {tools ? <PluginStatus tools={tools} /> : <Skeleton label="Conferindo o plugin" lines={1} />}
    </section>
  );
  return (
    <div className="space-y-6">
      {isBlocked && plugin}
      <section className={CARD}>
        <div className="border-b border-border px-6 py-5">
          <h2 className="text-base font-semibold">Comece o primeiro épico</h2>
          <p className="mt-1 text-text-muted">
            Você diz o que quer, o Claude escreve o plano e você aprova aqui.
          </p>
        </div>
        <ol className="divide-y divide-border">
          <StartStep n={1} title="Escreva o que você quer">
            <ButtonLink to={`/${id}/epicos/novo`} variant="primary" icon={Plus}>
              Novo épico
            </ButtonLink>
          </StartStep>
          <StartStep n={2} title="Abra o Claude Code na pasta da empresa">
            <CommandLine command={`cd ${quoted(rootPath)} && claude`} />
          </StartStep>
          <StartStep n={3} title="Digite o atalho que o épico mostra">
            <p className="text-text-muted">
              Se for só texto, dá para começar direto por lá, com o atalho seguido do que você quer:
            </p>
            <CommandLine command="/flux:novo" />
          </StartStep>
        </ol>
      </section>
      {!isBlocked && plugin}
    </div>
  );
}

type OpenEpic = Pick<Epic, "key" | "title" | "kind">;

const epicPath = (companyId: string, { key, kind }: OpenEpic) =>
  kind === "global" ? `/${companyId}/bugs` : `/${companyId}/epicos/${key}`;

function EpicName({ companyId, epic }: { companyId: string; epic: OpenEpic }) {
  return (
    <Link to={epicPath(companyId, epic)} className="group block min-w-0">
      <span className="block truncate font-semibold group-hover:underline">{epic.title}</span>
      <span className="font-mono text-xs text-text-muted">{epic.key}</span>
    </Link>
  );
}

function Section({
  turn,
  title,
  count,
  children,
}: {
  turn: Turn;
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <TurnMark turn={turn} decorative />
        {title}
        <span className="font-normal text-text-muted tabular-nums">{count}</span>
      </h2>
      <ul className={cx(CARD, "mt-3 divide-y divide-border")}>{children}</ul>
    </section>
  );
}

function EpicGroup({
  companyId,
  epic,
  children,
}: {
  companyId: string;
  epic: OpenEpic;
  children: ReactNode;
}) {
  const isChanged = useRecentlyChanged(epic.key);
  return (
    <li
      data-epic={epic.key}
      className={cx(
        "grid gap-x-6 px-4 lg:grid-cols-[15rem_minmax(0,1fr)]",
        isChanged && "motion-safe:animate-changed motion-reduce:bg-accent-soft",
      )}
    >
      <div className="pt-3 lg:pb-3">
        <EpicName companyId={companyId} epic={epic} />
      </div>
      <ul className="min-w-0 divide-y divide-border">{children}</ul>
    </li>
  );
}

function Line({
  code,
  title,
  detail,
  since,
  action,
}: {
  code: string;
  title: ReactNode;
  detail: ReactNode;
  since?: string;
  action: ReactNode;
}) {
  return (
    <li data-code={code} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 grow basis-72">
        <p className="font-medium">{title}</p>
        <p className="truncate text-text-muted">{detail}</p>
      </div>
      {since && (
        <span className="w-24 shrink-0 text-text-muted lg:text-right">
          <RelativeTime at={since} />
        </span>
      )}
      <div className="flex justify-end lg:min-w-64">{action}</div>
    </li>
  );
}

const STEPS: readonly Action["code"][] = ["fazer_passo", "fazer_preparo"];

function targetOf(companyId: string, epic: Epic, action: Action): { to: string; label: string } {
  if (epic.kind === "global") return bugActionLink(companyId, action);
  const to = epicPath(companyId, epic);
  if (STEPS.includes(action.code)) return { to, label: "Ver o passo" };
  const ref = action.target?.kind === "pedido" ? `&ref=${action.target.ref}` : "";
  return { to: `${to}?acao=${action.code}${ref}`, label: actionLabel(action.code, epic.track) };
}

function criteriaText(tasks: HomeReport["activeSessions"][number]["tasks"]): string {
  const sum = (field: "checked" | "criteria") =>
    tasks.reduce((total, task) => total + task[field], 0);
  return `${sum("checked")} de ${plural(sum("criteria"), "critério", "critérios")}`;
}

function Report({ home, companyId }: { home: HomeReport; companyId: string }) {
  const [answering, setAnswering] = useState<Pendency | null>(null);
  const { yours, waitingOthers, idleEpics, idleRequests, activeSessions } = home;
  const idle = [
    ...idleEpics.map((item) => ({
      ...item,
      requests: idleRequests.find(({ epic }) => epic.key === item.epic.key)?.requests ?? [],
    })),
    ...idleRequests
      .filter(({ epic }) => !idleEpics.some((item) => item.epic.key === epic.key))
      .map((item) => ({ ...item, actions: [], stopped: null })),
  ];
  const working = activeSessions.filter(({ isWorking }) => isWorking);
  const total = (groups: typeof yours) => groups.flatMap(({ actions }) => actions).length;
  const first = yours[0]?.actions[0];
  const isQuiet = [yours, waitingOthers, idle, working].every(({ length }) => length === 0);

  return (
    <div className="space-y-8">
      {isQuiet && (
        <EmptyState title="Nada esperando por você">
          <p>Nenhum épico aberto precisa de decisão nem de atalho agora.</p>
        </EmptyState>
      )}
      {yours.length > 0 && (
        <Section turn="voce" title="Sua vez" count={total(yours)}>
          {yours.map(({ epic, actions }) => (
            <EpicGroup key={epic.key} companyId={companyId} epic={epic}>
              {actions.map((action) => {
                const { code, title, detail, target, since, pendency } = action;
                const variant = action === first ? "primary" : "secondary";
                const place = targetOf(companyId, epic, action);
                return (
                  <Line
                    key={`${code} ${target?.ref}`}
                    code={code}
                    title={title}
                    detail={withoutMarks(detail)}
                    since={since}
                    action={
                      pendency ? (
                        <Button variant={variant} onClick={() => setAnswering(pendency)}>
                          {answerLabel(pendency)}
                        </Button>
                      ) : (
                        <ButtonLink variant={variant} to={place.to}>
                          {place.label}
                        </ButtonLink>
                      )
                    }
                  />
                );
              })}
            </EpicGroup>
          ))}
        </Section>
      )}
      {working.length > 0 && (
        <Section turn="claude_trabalhando" title="Claude trabalhando" count={working.length}>
          {working.map(({ id, epicKey, epicTitle, role, tasks, request, lastSeenAt }) => (
            <li
              key={id}
              data-session={id}
              className="grid items-center gap-x-6 gap-y-1 px-4 py-3 lg:grid-cols-[15rem_minmax(0,1fr)_auto]"
            >
              {epicKey && epicTitle ? (
                <EpicName
                  companyId={companyId}
                  epic={{
                    key: epicKey,
                    title: epicTitle,
                    kind: epicKey === GLOBAL_EPIC_KEY ? "global" : "normal",
                  }}
                />
              ) : (
                <span className="text-text-muted">Conversa sem épico</span>
              )}
              <div className="min-w-0">
                {tasks.length === 0 && !request && (
                  <p className="font-medium">Sem tarefa em andamento</p>
                )}
                {request && (
                  <p className="truncate font-medium">
                    <Key>{request.key}</Key> {request.text}
                  </p>
                )}
                {tasks.map((task) => (
                  <p key={task.key} className="truncate font-medium">
                    <Key
                      to={
                        task.epicKey === GLOBAL_EPIC_KEY
                          ? `${bugsPath(companyId)}${bugLink(task.key)}`
                          : `/${companyId}/epicos/${task.epicKey}${taskLink(task.key)}`
                      }
                    >
                      {task.key}
                    </Key>{" "}
                    {task.agent !== null && (
                      <span className="font-normal text-text-muted">Agente {task.agent}: </span>
                    )}
                    {task.title}
                  </p>
                ))}
                <p className="text-text-muted">
                  Como {SESSION_ROLE_NAMES[role]}
                  {tasks.length > 1 && `, ${tasks.length} tarefas em andamento`}
                  {tasks.length > 0 && `, ${criteriaText(tasks)}`}
                </p>
              </div>
              <LastSignal at={lastSeenAt} />
            </li>
          ))}
        </Section>
      )}
      {idle.length > 0 && (
        <Section turn="claude_parado" title="Parado, esperando o Claude" count={idle.length}>
          {idle.map(({ epic, actions, stopped, requests }) => (
            <EpicGroup key={epic.key} companyId={companyId} epic={epic}>
              {actions.map(({ code, title, detail, command, newConversation }) => (
                <Line
                  key={code}
                  code={code}
                  title={title}
                  detail={
                    stopped
                      ? `${stopped.ended ? "A conversa terminou" : "A conversa parou de responder"} com ${stopped.taskKeys.join(", ")} em andamento`
                      : detail
                  }
                  action={
                    command && (
                      <CommandLine command={command} newConversation={newConversation ?? false} />
                    )
                  }
                />
              ))}
              {requests.map(({ key, text }) => (
                <Line
                  key={key}
                  code="atender_pedido"
                  title={`Atender o pedido ${key}`}
                  detail={text}
                  action={<CommandLine command={requestCommand(key)} newConversation />}
                />
              ))}
            </EpicGroup>
          ))}
        </Section>
      )}
      {waitingOthers.length > 0 && (
        <Section turn="terceiros" title="Esperando terceiros" count={total(waitingOthers)}>
          {waitingOthers.map(({ epic, actions }) => (
            <EpicGroup key={epic.key} companyId={companyId} epic={epic}>
              {actions.map(
                ({ pendency, since, code }) =>
                  pendency && (
                    <Line
                      key={pendency.key}
                      code={code}
                      title={
                        <>
                          <Key>{pendency.key}</Key> {pendency.title}
                        </>
                      }
                      detail={`${pendency.whoDecides ? `Depende de ${pendency.whoDecides}. ` : ""}${holdsText(pendency)}`}
                      since={since}
                      action={
                        <Button onClick={() => setAnswering(pendency)}>
                          {answerLabel(pendency)}
                        </Button>
                      }
                    />
                  ),
              )}
            </EpicGroup>
          ))}
        </Section>
      )}
      {answering && (
        <PendencyDialog
          companyId={companyId}
          pendency={answering}
          onClose={() => setAnswering(null)}
        />
      )}
    </div>
  );
}

function Rest({ companyId, epics }: { companyId: string; epics: readonly EpicSummary[] }) {
  const closed = epics.filter(({ closedAt }) => closedAt !== null);
  const { data: summary } = useBugSummary(companyId);
  const { critica = 0, alta = 0, media = 0, baixa = 0 } = summary?.numbers ?? {};
  const bugs = countText({ critica, alta, media, baixa });
  return (
    <div className={cx(CARD, "mt-8 divide-y divide-border")}>
      <p className="flex flex-wrap items-center gap-x-4 px-6 py-4">
        <span className="font-semibold">Bugs globais</span>
        <span className="grow text-text-muted">
          {summary && (bugs ? `Abertos: ${bugs}` : "Nenhum aberto")}
        </span>
        <Link to={`/${companyId}/bugs`} className="font-medium text-accent hover:underline">
          Ver bugs globais
        </Link>
      </p>
      {closed.length > 0 && (
        <Disclosure
          title="Épicos encerrados"
          summary={plural(closed.length, "encerrado", "encerrados")}
        >
          <ul className="divide-y divide-border">
            {closed.map(({ key, title, closedAt }) => (
              <li key={key} className="flex gap-4 py-2">
                <Key to={`/${companyId}/epicos/${key}`}>{key}</Key>
                <span className="min-w-0 grow truncate">{title}</span>
                <span className="text-text-muted">{closedAt && formatDateTime(closedAt)}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}

export function HomePage() {
  const { id } = useCurrentCompany();
  const { data: epics } = useEpics(id);
  const normal = epics?.filter(({ kind }) => kind === "normal") ?? [];
  const hasEpic = normal.length > 0;
  const { data: home } = useHome(id, hasEpic);
  return (
    <Page
      title="Início"
      live
      actions={
        hasEpic && (
          <ButtonLink to={`/${id}/epicos/novo`} icon={Plus}>
            Novo épico
          </ButtonLink>
        )
      }
    >
      {epics && !hasEpic ? (
        <FirstEpic />
      ) : home ? (
        <>
          <Report home={home} companyId={id} />
          <Rest companyId={id} epics={normal} />
        </>
      ) : (
        <Skeleton lines={6} />
      )}
    </Page>
  );
}
