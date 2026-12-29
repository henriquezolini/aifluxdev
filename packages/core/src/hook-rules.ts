import { PHASE_LABELS } from "./labels.ts";
import type { Epic } from "./model/epic.ts";
import type { Pendency } from "./model/pendency.ts";
import type { Phase } from "./model/phase.ts";
import type { Session } from "./model/session.ts";
import type { Task } from "./model/task.ts";
import { openPendencies } from "./pendency-rules.ts";
import type { Missing } from "./result.ts";
import { keysWithAgents, withAgent } from "./task-machine.ts";

export const SESSION_RULES = [
  "O quadro só muda pelo comando flux, nunca por arquivo, banco ou API.",
  "Uma tarefa por vez: flux assumir T-n antes de editar código. Agente que você lança tem a dele: flux assumir T-n --agente nome.",
  "Critério só é marcado depois de verificado, com a evidência do que foi executado.",
  "Quem implementou não confere: a conferência é de outra conversa.",
  "Defeito que você notar no sistema, em qualquer momento e mesmo sem relação com o que está fazendo, é registrado na hora com flux bug criar e não é corrigido junto.",
  "Em dúvida sobre o que fazer agora, rode flux proximo.",
] as const;

export type HookDecision = { decision: "allow" | "deny" | "ask"; reason: string };
export type EditPlace =
  | { kind: "rascunho" }
  | { kind: "dados" }
  | { kind: "livre" }
  | { kind: "repositorio"; repo: string };

const deny = (reason: string): HookDecision => ({ decision: "deny", reason });

const AFTER_VERIFICATION =
  "Depois da conferência o código não é alterado aqui. Se precisa de correção, peça para eu voltar o épico para a execução, na tela.";
const READ_ONLY = "Nesta fase o código não é alterado.";

const VERIFYING = `${READ_ONLY} Defeito é registrado, não corrigido: flux bug criar`;

const PHASE_BLOCKS: Partial<Record<Phase, string>> = {
  planejar: READ_ONLY,
  revisar: READ_ONLY,
  conferir: VERIFYING,
  publicar: AFTER_VERIFICATION,
  subir: AFTER_VERIFICATION,
};

export function decideEdit(
  place: EditPlace,
  {
    epic,
    tasks,
    session,
  }: { epic: Epic | null; tasks: readonly Task[]; session?: Pick<Session, "role"> },
): HookDecision | null {
  if (place.kind === "rascunho") return { decision: "allow", reason: "Rascunho do painel." };
  if (place.kind === "dados") {
    return deny("Documento guardado não é editado. Rode flux doc editar EP-n tipo.");
  }
  if (place.kind === "livre" || epic === null) return null;
  const isGlobal = epic.kind === "global";
  const blocked = isGlobal ? undefined : PHASE_BLOCKS[epic.phase];
  if (blocked) return deny(blocked);
  if (!isGlobal && epic.phase !== "executar") return null;
  const [first, ...others] = tasks;
  if (!first && session?.role === "conferir") return deny(VERIFYING);
  if (!first) return deny("Assuma uma tarefa antes de editar: flux assumir T-n");
  const repos = [...new Set(tasks.flatMap(({ targets }) => targets.map(({ repo }) => repo)))];
  if (repos.includes(place.repo)) return null;
  const known = repos.join(", ") || "nenhum";
  const target = others.length === 0 ? first.key : "T-n";
  return {
    decision: "ask",
    reason: `${place.repo} não está entre os repositórios de ${tasks.map(({ key }) => key).join(", ")} (${known}). Se a edição faz parte da tarefa, inclua: flux tarefa registrar ${target} --repo ${place.repo} --branch nome`,
  };
}

const BOARD_ONLY = "O quadro só muda pelo comando flux.";

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

function segmentsOf(command: string): string[] {
  const segments: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (let index = 0; index < command.length; index += 1) {
    const char = command.charAt(index);
    const separates = quote === null && /[;|&\n]/.test(char) && !/[<>]&?$/.test(current);
    if (separates) {
      segments.push(current);
      current = "";
      continue;
    }
    current += char;
    if (char === "\\" && quote !== "'") {
      index += 1;
      current += command.charAt(index);
    } else if (char === quote) quote = null;
    else if (quote === null && (char === '"' || char === "'")) quote = char;
  }
  return [...segments, current];
}

const isFlux = (segment: string): boolean =>
  /^\s*(?:[A-Za-z_]\w*=\S*\s+)*(?:\S*\/)?flux(?:\s|$)/.test(segment) && !/\$\(|`|<\(/.test(segment);

export type PanelPlace = { port: string; homes: readonly string[] };

export function decideCommand(command: string, { port, homes }: PanelPlace): HookDecision | null {
  const home = `(?:${homes.map(escaped).join("|")})`;
  const outside = segmentsOf(command)
    .filter((segment) => !isFlux(segment))
    .join("\n");
  const address = new RegExp(
    `(?:127\\.0\\.0\\.1|localhost):${port}(?!\\d)|\\$\\{?FLUX_URL\\b`,
    "i",
  );
  const usesDatabase =
    /\bsqlite3\b/.test(outside) && new RegExp(`${home}(?![\\w.-])|\\bflux\\.db\\b`).test(outside);
  const redirects = command.matchAll(
    new RegExp(`>{1,2}\\|?\\s*["']?${home}(?![\\w.-])([^\\s;|&]*)`, "g"),
  );
  const writesData = [...redirects].some(
    ([, path = ""]) =>
      !/^["'}]*\/+rascunhos\//.test(path) || /(?:^|\/)\.\.(?:\/|["']|$)/.test(path),
  );
  const isBlocked =
    address.test(outside) || /x-flux-token/i.test(outside) || usesDatabase || writesData;
  return isBlocked ? deny(BOARD_ONLY) : null;
}

export type StopScene = {
  epic: Epic | null;
  tasks: Task[];
  pendencies: Pendency[];
  missing: Missing[] | null;
};
export type StopReminder = { reason: string; onceFor: string | null };

function chargeTasks(tasks: readonly Task[]): string | null {
  const [first, ...others] = tasks;
  if (!first) return null;
  const isOne = others.length === 0;
  const key = isOne ? first.key : "T-n";
  const epicKey = tasks.every((task) => task.epicKey === first.epicKey) ? first.epicKey : "EP-n";
  return [
    isOne
      ? `${first.key} continua em andamento${withAgent(first)}. Antes de parar, faça um destes:`
      : `${tasks.length} tarefas continuam em andamento: ${keysWithAgents(tasks)}. Antes de parar, faça um destes com cada uma, trocando T-n pela chave dela:`,
    `- terminou: flux entregar ${key} "nota"`,
    `- falta resposta minha: flux pendencia criar ${epicKey} --arquivo pendencia.json e flux bloquear ${key} "motivo" --pendencia P-n`,
    `- travou: flux bloquear ${key} "o que impede"`,
    `- não vai continuar agora: flux soltar ${key} "onde parou"`,
  ].join("\n");
}

export function decideStop({ epic, tasks, pendencies, missing }: StopScene): StopReminder | null {
  if (tasks.length > 0) {
    const waiting = openPendencies(pendencies, "tarefa").map(({ blocks }) => blocks.ref);
    const reason = chargeTasks(tasks.filter(({ key }) => !waiting.includes(key)));
    return reason === null ? null : { reason, onceFor: null };
  }
  if (!epic || missing === null || missing.length > 0) return null;
  return {
    reason: [
      `${epic.key} já tem tudo o que ${PHASE_LABELS[epic.phase]} pede, e a fase não foi entregue.`,
      `Se ainda falta algo, diga o que falta e pare. Se terminou:`,
      `Próximo: flux fase entregar ${epic.key} "nota"`,
    ].join("\n"),
    onceFor: `${epic.key} ${epic.phase} ${epic.round}`,
  };
}
