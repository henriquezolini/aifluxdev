import { canClaimGlobalBug } from "./bug-rules.ts";
import type { EpicSnapshot } from "./epic-machine.ts";
import type { Company, PrStandard } from "./model/company.ts";
import type { Event } from "./model/event.ts";
import type { Session } from "./model/session.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Bug, Task } from "./model/task.ts";
import { BUGS_PER_VERIFICATION, inPublicationOrder, isSessionActive } from "./next-action.ts";
import { openPendencies } from "./pendency-rules.ts";
import { stateLabel } from "./situation.ts";
import { areDependenciesReady, runningTasks, sessionsThatWorked } from "./task-machine.ts";
import { plainWords } from "./text.ts";

export type LeftOut = { key: string; reason: string };
export type BugQueue = { running: Bug[]; ready: Bug[]; left: LeftOut[] };
export type BugVerification = { now: Bug[]; remaining: number; worked: Bug[]; left: LeftOut[] };

export type LeftTask<T extends Task = Task> = { task: T; isActive: boolean };

export function tasksInProgress<T extends Task>(
  tasks: readonly T[],
  sessions: readonly Session[],
  sessionId: string | null,
  now: Timestamp,
): { own: T[]; left: LeftTask<T>[] } {
  const own = runningTasks(sessionId, tasks);
  const left = tasks
    .filter((task) => task.status === "doing" && !own.includes(task))
    .map((task) => ({
      task,
      isActive: sessions.some(
        (session) => session.id === task.ownerSessionId && isSessionActive(session, now),
      ),
    }));
  return { own, left: own.length === 0 ? left : left.filter(({ isActive }) => !isActive) };
}

const isBug = (task: Task): task is Bug => task.type === "bug";

function unknownKeys(bugs: readonly Bug[], wanted: readonly string[]): LeftOut[] {
  return wanted
    .filter((key) => !bugs.some((bug) => bug.key === key))
    .map((key) => ({ key, reason: "não está em Bugs globais" }));
}

export function bugQueue(
  { tasks, pendencies }: Pick<EpicSnapshot, "tasks" | "pendencies">,
  company: Company,
  wanted: readonly string[] = [],
): BugQueue {
  const bugs = inPublicationOrder(tasks.filter(isBug)) as Bug[];
  const isWanted = ({ key, queued }: Bug) => (wanted.length > 0 ? wanted.includes(key) : queued);
  const running = bugs.filter(
    (bug) => bug.status === "doing" && (wanted.length === 0 || isWanted(bug)),
  );
  const chosen = bugs.filter((bug) => bug.status !== "doing" && isWanted(bug));
  const left = unknownKeys(bugs, wanted);
  const ready: Bug[] = [];
  for (const bug of chosen) {
    const reason = whyNot(bug);
    if (reason === null) ready.push(bug);
    else if (wanted.length > 0 || bug.status === "todo" || bug.status === "blocked") {
      left.push({ key: bug.key, reason });
    }
  }
  return { running, ready, left };

  function whyNot(bug: Bug): string | null {
    if (bug.status === "blocked") return `está bloqueado: ${bug.blockedReason ?? "sem motivo"}`;
    if (bug.status !== "todo") return `está em "${stateLabel(bug)}"`;
    if (bug.waitingOn?.trim()) return `espera: ${bug.waitingOn.trim()}`;
    if (!canClaimGlobalBug(bug, company).ok) return "falta o código da tarefa, que a empresa exige";
    const held = openPendencies(pendencies, "tarefa").find(({ blocks }) => blocks.ref === bug.key);
    if (held) return `espera a resposta de ${held.key}`;
    const known = [...ready, ...running].map(({ key }) => key);
    const dependsOn = bug.dependsOn.filter((key) => !known.includes(key));
    return areDependenciesReady({ ...bug, dependsOn }, tasks)
      ? null
      : `depende de ${dependsOn.join(", ")}`;
  }
}

export function bugsToVerify(
  tasks: readonly Task[],
  sessionId: string | null,
  wanted: readonly string[] = [],
): BugVerification {
  const bugs = tasks.filter(isBug);
  const chosen = wanted.length > 0 ? bugs.filter(({ key }) => wanted.includes(key)) : bugs;
  const waiting = inPublicationOrder(chosen.filter(({ status }) => status === "review")) as Bug[];
  const hasWorked = (bug: Bug) => sessionId !== null && sessionsThatWorked(bug).has(sessionId);
  const free = waiting.filter((bug) => !hasWorked(bug));
  const now = free.slice(0, BUGS_PER_VERIFICATION);
  return {
    now,
    remaining: free.length - now.length,
    worked: waiting.filter(hasWorked),
    left: [
      ...unknownKeys(bugs, wanted),
      ...chosen
        .filter(({ status }) => wanted.length > 0 && status !== "review")
        .map((bug) => ({ key: bug.key, reason: `está em "${stateLabel(bug)}"` })),
    ],
  };
}

const RECENT_COMMITS = "no formato dos commits recentes do repositório (git log --oneline -10)";

export function commitGuide(
  { commitPattern }: Pick<Company, "commitPattern">,
  example: { type: string; code: string; title: string },
): string {
  const pattern = commitPattern.trim();
  if (!pattern) return RECENT_COMMITS;
  if (!/\{(?:tipo|codigo|titulo)\}/.test(pattern))
    return `seguindo: ${pattern.replace(/\s*\n\s*/g, " ")}`;
  const text = pattern
    .replaceAll("{tipo}", example.type)
    .replaceAll("{codigo}", example.code)
    .replaceAll("{titulo}", example.title);
  return `como em "${text}"`;
}

const SECTION_GUIDANCE: Readonly<Record<string, string>> = {
  "o que muda":
    "o comportamento novo, em frases para quem usa o sistema, e os pontos técnicos que o revisor precisa olhar.",
  "o que nao muda": "o que continua igual com o recurso desligado, e os contratos preservados.",
  "como foi testado":
    "o que foi executado, onde e o resultado, com números; o que não pôde ser testado e por quê.",
  "o que o deploy exige": "migração, variável, permissão, ordem, e a volta em uma linha.",
  "outros prs e ordem": "os demais PRs deste trabalho, com link, e a ordem de publicação.",
};
const UNKNOWN_SECTION = "o que vale para este PR; se não se aplica, diga por quê.";

export type PrSection = { name: string; guidance: string };

export function prSections({ prStandard }: Pick<Company, "prStandard">): {
  sections: PrSection[];
  general: string;
} {
  const names = prStandard.requiredSections;
  const written = new Map<string, string>();
  const general: string[] = [];
  for (const line of prStandard.guidance.split(/\r?\n/)) {
    const [, title = "", text = ""] = /^[\s*-]*([^:*]+?)\**\s*:\**\s*(.+)$/.exec(line) ?? [];
    const name = names.find((item) => plainWords(item) === plainWords(title));
    if (name !== undefined && title) written.set(name, text.trim());
    else if (line.trim()) general.push(line.trim());
  }
  return {
    sections: names.map((name) => ({
      name,
      guidance: written.get(name) ?? sectionGuidance(name),
    })),
    general: general.join(" "),
  };
}

export const sectionGuidance = (name: string): string =>
  SECTION_GUIDANCE[plainWords(name)] ?? UNKNOWN_SECTION;

export type PrStandardDraft = { sections: PrSection[]; general: string; forbiddenTerms: string[] };

const isBadName = (name: string) => /[:*\n]/.test(name);

export function prStandardProblem({ sections }: Pick<PrStandardDraft, "sections">): string | null {
  const names = sections.map(({ name }) => plainWords(name));
  if (names.includes("")) return "Toda seção precisa de um nome.";
  if (sections.some(({ name }) => isBadName(name))) {
    return "O nome da seção não pode ter dois-pontos nem asterisco.";
  }
  if (new Set(names).size < names.length) return "Há duas seções com o mesmo nome.";
  return null;
}

export function writePrStandard({
  sections,
  general,
  forbiddenTerms,
}: PrStandardDraft): PrStandard {
  const own = sections
    .map(({ name, guidance }) => ({
      name: name.trim(),
      text: guidance.replace(/\s+/g, " ").trim(),
    }))
    .filter(({ name, text }) => text !== "" && text !== sectionGuidance(name));
  return {
    requiredSections: sections.map(({ name }) => name.trim()),
    guidance: [general.trim(), ...own.map(({ name, text }) => `${name}: ${text}`)]
      .filter(Boolean)
      .join("\n"),
    forbiddenTerms: forbiddenTerms.map((term) => term.trim()).filter(Boolean),
  };
}

export const EXAMPLE_WORK = { type: "feat", code: "TS-0000", title: "avisos por central" } as const;

export function prSkeleton(company: Pick<Company, "commitPattern" | "prStandard">): {
  title: string;
  sections: PrSection[];
} {
  return { title: commitGuide(company, EXAMPLE_WORK), sections: prSections(company).sections };
}

const RETURN_EVENTS = [
  "volta_para_execucao",
  "conferencia_devolvida",
  "epico_reaberto",
  "veredito",
] as const;
const REFUSAL_EVENTS = ["tarefa_reprovada", "tarefa_devolvida"] as const;

const isOneOf = (types: readonly string[], { type }: Event) => types.includes(type);

export function whyReturned(newestFirst: readonly Event[]): string | null {
  return newestFirst.find((event) => isOneOf(RETURN_EVENTS, event))?.summary ?? null;
}

export function whyRefused(taskKey: string, newestFirst: readonly Event[]): string | null {
  const last = newestFirst.find(
    (event) => event.taskKey === taskKey && isOneOf([...REFUSAL_EVENTS, "tarefa_entregue"], event),
  );
  return last && isOneOf(REFUSAL_EVENTS, last) ? last.summary : null;
}

export function reviewRequests(newestFirst: readonly Event[]): string[] {
  const start = newestFirst.findIndex(({ type }) => type === "fase_entregue");
  return newestFirst
    .slice(0, start === -1 ? newestFirst.length : start)
    .filter((event) => isOneOf(["revisao_pedida", "ajustes_pedidos"], event))
    .map(({ summary }) => summary);
}
