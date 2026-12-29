import {
  type Action,
  awaitsChoice,
  commentsAwaitingFix,
  commentsToAnalyze,
  commitGuide,
  DOC_TYPE_LABELS,
  EPIC_TRANSITIONS,
  type Epic,
  type EpicRequest,
  type FoundComment,
  isBlocking,
  isClosedTask,
  keysWithAgents,
  type NextActionSnapshot,
  type Phase,
  PR_STATE_LABELS,
  type RepoUsage,
  requestPlace,
  reviewRequests,
  stepsOfKind,
  suggestedBranch,
  type Task,
  tasksInProgress,
  troubledPullRequests,
  whyRefused,
  whyReturned,
} from "@flux/core";
import { coordinationText, epicExample, prStandardText, workRules } from "./blocks.ts";
import {
  active,
  asLines,
  documentPathOf,
  joined,
  lastDocument,
  leftValues,
  NOT_WRITTEN,
  type OrderScene,
  oneLine,
  plural,
  repositoryNames,
  taskLine,
} from "./scene.ts";
import { fillFile, type Values } from "./template.ts";

export const lineOfDocument = (label: string, path: string | null): string =>
  `${label}: ${path ?? NOT_WRITTEN}`;

function basics({ snapshot: { epic }, company }: OrderScene): Values {
  return {
    ep: epic.key,
    branch: suggestedBranch(epic, company),
    commit: commitGuide(company, epicExample(epic)),
    completa: epic.track === "completa",
    simples: epic.track === "simples",
    janela: epic.window?.trim().replace(/\.$/, "") ?? null,
  };
}

function planning(scene: OrderScene): Values {
  const { snapshot, decisions } = scene;
  const { epic, tasks, pendencies } = snapshot;
  const written = (["plano", "plano-executivo"] as const).flatMap((type) => {
    const path = documentPathOf(scene, type);
    return path === null ? [] : [lineOfDocument(DOC_TYPE_LABELS[type], path)];
  });
  const done = [
    ...written,
    ...active(tasks).map((task) => taskLine(scene, task)),
    ...(pendencies.length > 0
      ? [
          `${plural(pendencies.length, "pendência", "pendências")}: flux pendencia listar ${epic.key}`,
        ]
      : []),
    ...(decisions.length > 0
      ? [`${plural(decisions.length, "decisão", "decisões")}: flux decisao listar ${epic.key}`]
      : []),
  ];
  return {
    objetivo:
      epic.objective.trim() || `${oneLine(epic.title)} (sem descrição: pergunte o que falta).`,
    jaFeito: done.length > 0,
    feito: asLines(done),
  };
}

function reviewing(scene: OrderScene): Values {
  const { snapshot, events } = scene;
  const { pendencies } = snapshot;
  const requests = reviewRequests(events).map(oneLine);
  return {
    leituras: asLines([
      lineOfDocument("Plano", documentPathOf(scene, "plano")),
      lineOfDocument("Plano executivo", documentPathOf(scene, "plano-executivo")),
    ]),
    comentarios: requests.length > 0,
    pedidos: asLines(requests),
    haPendencias: pendencies.length > 0,
    pendencias: asLines(
      pendencies.map(({ key, title, answer, status }) =>
        joined(
          key,
          oneLine(title),
          status === "resolvida" ? `resposta: ${oneLine(answer ?? "")}` : "ainda sem resposta",
        ),
      ),
    ),
  };
}

function whatNow(
  { epic, tasks }: NextActionSnapshot,
  action: Action,
  own: readonly Task[],
  left: readonly Task[],
): string {
  const target = action.target?.ref ?? "";
  const [first, ...others] = own;
  if (first && others.length === 0 && first.agent === null) {
    return `Agora: ${first.key} já está com esta conversa. Rode flux tarefa ver ${first.key} e continue de onde parou.`;
  }
  if (first) {
    return `Agora: já estão com esta conversa ${keysWithAgents(own)}. Rode flux tarefa ver em cada uma e continue de onde parou. Agente que não está mais rodando é lançado de novo, na mesma cópia.`;
  }
  if (left.length > 0) {
    return `Agora: ${keysWithAgents(left)}, que outra conversa deixou em andamento.`;
  }
  if (action.code === "executar") return `Comece por ${target}: flux assumir ${target}.`;
  if (action.code === "destravar") {
    const blocked = tasks.find(({ status }) => status === "blocked");
    return [
      "Nenhuma tarefa pode começar. Veja o que impede cada uma (flux tarefa ver) e destrave a que já pode andar",
      blocked ? `, com flux retomar ${blocked.key}` : "",
      `. O que depende de mim vira pendência: flux pendencia criar ${epic.key} --arquivo caminho.`,
    ].join("");
  }
  return epic.round === 1
    ? 'Todas as tarefas foram entregues. Falta o que está em "Como terminar".'
    : `Não há tarefa aberta. Se o motivo da volta ainda pede trabalho, crie a tarefa antes: flux tarefa criar ${epic.key} --arquivo caminho. Se já foi feito, siga para "Como terminar".`;
}

const isReadByPanel = (pullRequests: NextActionSnapshot["pullRequests"]) =>
  pullRequests.every(({ state, syncedAt }) => state !== "aberto" || syncedAt !== null);

const commentLine = ({ pr, comment }: FoundComment): string =>
  joined(
    comment.id,
    `PR ${pr.number === null ? "" : `#${pr.number} `}de ${pr.repo}`,
    pr.branch,
    comment.path && `${comment.path}${comment.line === null ? "" : `:${comment.line}`}`,
    `de ${comment.author}`,
    comment.analysis?.bugKey,
    comment.note && `minha observação: ${oneLine(comment.note)}`,
  );

const analyzing = ({ snapshot, company }: OrderScene): Values => ({
  comentarios: asLines(commentsToAnalyze(snapshot.pullRequests).map(commentLine)),
  semFerramenta: company.hideToolInArtifacts,
});

function answeringPullRequests({ snapshot, company }: OrderScene): string | null {
  const troubled = troubledPullRequests(snapshot.pullRequests);
  if (troubled.length === 0) return null;
  const isRead = isReadByPanel(snapshot.pullRequests);
  return fillFile("responder-pr", {
    ep: snapshot.epic.key,
    principal: company.mainBranch,
    comLeitura: isRead,
    semLeitura: !isRead,
    prs: asLines(
      troubled.map(({ pr, problems }) =>
        joined(
          pr.number === null ? pr.repo : `PR #${pr.number} de ${pr.repo}`,
          pr.branch,
          problems.join(", "),
          pr.url,
        ),
      ),
    ),
  });
}

const OPEN = ["todo", "doing", "blocked"];
const isOptional = (task: Task) =>
  task.type === "bug" && task.status === "todo" && !isBlocking(task) && !task.queued;

function executing(scene: OrderScene, action: Action): Values {
  const { snapshot, events, sessionId } = scene;
  const { epic } = snapshot;
  const tasks = active(snapshot.tasks);
  const isFirstRound = epic.round === 1;
  const listed = isFirstRound ? tasks : tasks.filter(({ status }) => OPEN.includes(status));
  const { own, left } = tasksInProgress(tasks, snapshot.sessions, sessionId, scene.now);
  const reason = whyReturned(events);
  const closed = tasks.length - listed.length;
  return {
    primeiraRodada: isFirstRound,
    outraRodada: !isFirstRound,
    haEscolha: tasks.some((task) => awaitsChoice(epic, task)),
    plano: documentPathOf(scene, "plano") ?? NOT_WRITTEN,
    motivo: reason ? `O motivo: ${oneLine(reason)}` : "O motivo está em flux historico.",
    conferencia: documentPathOf(scene, "conferencia"),
    responderPr: answeringPullRequests(scene),
    tarefas: asLines(
      listed.map((task) => {
        const refused = whyRefused(task.key, events);
        return taskLine(
          scene,
          task,
          task.status === "blocked" && oneLine(task.blockedReason ?? ""),
          awaitsChoice(epic, task)
            ? "espera a minha escolha: não mexa"
            : isOptional(task) && "opcional: não segura a entrega",
          refused && `voltou: ${oneLine(refused)}`,
        );
      }),
    ),
    fechadas:
      closed > 0 &&
      `${closed === 1 ? "A outra já foi entregue ou conferida e não muda" : `As outras ${closed} já foram entregues ou conferidas e não mudam`}.`,
    agora: whatNow(
      snapshot,
      action,
      own,
      left.map(({ task }) => task),
    ),
    ...leftValues(left),
    preparar:
      isFirstRound &&
      tasks.every((task) => task.status === "todo" && task.workedSessionIds.length === 0),
    coordenar: coordinationText(scene, "corrigir", "epico", suggestedBranch(epic, scene.company)),
    oTeste: fillFile("o-teste-e-seu", {}),
    regrasDeTrabalho: workRules(scene, epic.code ?? epic.key),
  };
}

function verifying(scene: OrderScene): Values {
  const { snapshot } = scene;
  const { epic, documents } = snapshot;
  const tasks = active(snapshot.tasks);
  const waiting = tasks.filter(({ status }) => status === "review");
  const verified = tasks.filter(({ status }) => status === "verified" || status === "done").length;
  const attachments = documents.filter(({ type }) => type === "anexo");
  const previous = documentPathOf(scene, "conferencia");
  const targets = [
    ...new Set(tasks.flatMap(({ targets }) => targets.map((t) => joined(t.repo, t.branch)))),
  ];
  return {
    coordenar: coordinationText(scene, "conferir", "epico"),
    primeiraRodada: epic.round === 1,
    outraRodada: epic.round > 1,
    rodada: epic.round,
    foco: epic.verificationFocus?.trim(),
    leituras: asLines([
      lineOfDocument("Plano", documentPathOf(scene, "plano")),
      lineOfDocument("Relatório", documentPathOf(scene, "relatorio")),
      ...(epic.track === "completa"
        ? [lineOfDocument("Roteiro de deploy", documentPathOf(scene, "roteiro-deploy"))]
        : []),
      ...attachments.map((item) => `Anexo, ${oneLine(item.title)}: ${scene.pathOf(item)}`),
      ...(previous ? [`Última conferência gravada: ${previous}`] : []),
    ]),
    tarefas: asLines(
      waiting.length > 0
        ? waiting.map((task) =>
            taskLine(scene, task, plural(task.criteria.length, "critério", "critérios")),
          )
        : ["Nenhuma aguardando conferência."],
    ),
    fechadas:
      verified > 0 &&
      `${verified === 1 ? "A outra já foi conferida e não é refeita" : `As outras ${verified} já foram conferidas e não são refeitas uma a uma`}: a regressão do conjunto mostra se ${verified === 1 ? "continua" : "continuam"} valendo.`,
    branches: asLines(
      targets.length > 0 ? targets : ["Nenhuma registrada: as tarefas não mexeram em repositório."],
    ),
    oTeste: fillFile("refazer-o-teste", {}),
  };
}

function repositoryLines(usage: readonly RepoUsage[], base: string): string[] {
  const count = (value: number | null, text: string) => value !== null && `${value} ${text}`;
  return usage.flatMap(({ repo, branches, pr, verifiedInGit }) =>
    branches.map((item) =>
      joined(
        repo,
        item.branch,
        verifiedInGit ? plural(item.commits.length, "commit", "commits") : "não lida no git",
        count(item.behind, `atrás da ${base}`),
        item.pushed ? "já enviada" : "ainda não enviada",
        pr?.branch === item.branch && `PR ${PR_STATE_LABELS[pr.state].toLowerCase()}: ${pr.url}`,
      ),
    ),
  );
}

function publishing(scene: OrderScene): Values {
  const { snapshot, company, repositories } = scene;
  const { epic, documents, pullRequests } = snapshot;
  const answers = lastDocument(documents, "anexo", ({ title }) => title === "respostas-prs");
  const lines = repositoryLines(repositories, company.mainBranch);
  const fixed = commentsAwaitingFix(pullRequests);
  return {
    repositorios: asLines(
      lines.length > 0 ? lines : ["Nenhum: as tarefas não registraram branch."],
    ),
    roteiro: documentPathOf(scene, "roteiro-deploy") ?? NOT_WRITTEN,
    antesDoPush: fillFile("antes-do-push", {
      principal: company.mainBranch,
      conflito: `volte o épico, com flux fase voltar ${epic.key} "conflito com a principal", rode flux proximo ${epic.key} e resolva lá`,
      falha: `volte o épico para corrigir, com flux fase voltar ${epic.key} "o que falhou", e rode flux proximo ${epic.key}`,
    }),
    jaPublicado: pullRequests.length > 0,
    primeiraVez: pullRequests.length === 0,
    respostas: answers && scene.pathOf(answers),
    respondeNoGitHub: !answers && !isReadByPanel(pullRequests),
    haCorrigidos: fixed.length > 0,
    corrigidos: asLines(fixed.map(commentLine)),
    padraoDePr: prStandardText(company, epicExample(epic)),
  };
}

const stepStatus = ({ doneAt, checkedAt }: { doneAt: string | null; checkedAt: string | null }) => {
  if (checkedAt !== null) return "conferido";
  return doneAt === null ? "a fazer" : "feito, a conferir";
};

export function stepLines(steps: NextActionSnapshot["steps"]): string[] {
  return stepsOfKind(steps, "passo").map((step) =>
    joined(`Passo ${step.n}`, oneLine(step.title), step.taskKey, stepStatus(step)),
  );
}

function deploying(scene: OrderScene, action: Action): Values {
  const { steps, tasks, pullRequests } = scene.snapshot;
  const script = stepsOfKind(steps, "passo");
  const current = script.find((step) => step.checkedAt === null);
  const isDefining = action.code === "definir_passos";
  const isLast = current !== undefined && current === script.at(-1);
  const live = pullRequests.filter(({ state }) => state !== "fechado" && state !== "em_producao");
  return {
    roteiro: documentPathOf(scene, "roteiro-deploy") ?? NOT_WRITTEN,
    definir: isDefining,
    conferir: !isDefining,
    passos: asLines(stepLines(steps)),
    passo: current?.n,
    ultimo: isLast,
    naoUltimo: !isLast,
    haPrs: live.length > 0,
    semPrs: live.length === 0,
    prs: asLines(
      live.map(({ id, repo, number }) =>
        joined(
          `flux pr atualizar ${id} --estado em_producao`,
          number === null ? repo : `#${number} de ${repo}`,
        ),
      ),
    ),
    repositorios: repositoryNames(scene, active(tasks)),
  };
}

type PhaseOrder = {
  name: string;
  role: "planejar" | "executar" | "conferir" | "publicar" | "subir";
};
const ORDER_OF: Partial<Record<Action["code"], PhaseOrder>> = {
  planejar: { name: "planejar", role: "planejar" },
  revisar: { name: "revisar", role: "planejar" },
  executar: { name: "executar", role: "executar" },
  destravar: { name: "executar", role: "executar" },
  fechar_execucao: { name: "executar", role: "executar" },
  conferir: { name: "conferir", role: "conferir" },
  publicar: { name: "publicar", role: "publicar" },
  definir_passos: { name: "subir", role: "subir" },
  conferir_passo: { name: "subir", role: "subir" },
  analisar_comentarios: { name: "analisar-comentarios", role: "publicar" },
};

const VALUES: Record<string, (scene: OrderScene, action: Action) => Values> = {
  planejar: planning,
  revisar: reviewing,
  executar: executing,
  conferir: verifying,
  publicar: publishing,
  subir: deploying,
  "analisar-comentarios": analyzing,
};

export function phaseOrder(action: Action): PhaseOrder {
  const found = ORDER_OF[action.code];
  if (!found) throw new Error(`Não há ordem para a ação ${action.code}.`);
  return found;
}

export function phaseValues(scene: OrderScene, action: Action): Values {
  const { name } = phaseOrder(action);
  return { ...basics(scene), ...VALUES[name]?.(scene, action) };
}

const WORKABLE: readonly Epic["phase"][] = ["planejar", "revisar", "executar"];

export function requestValues(scene: OrderScene, request: EpicRequest | null): Values {
  const { epic, pendencies, tasks } = scene.snapshot;
  const open = pendencies.filter(({ status }) => status === "aberta").length;
  const isAboutBugs = request !== null && epic.kind === "global";
  const bugs = tasks.filter((task) => !isClosedTask(task)).length;
  return {
    ...changeValues(scene, request && !isAboutBugs ? epic : null),
    epico: request && epic.key,
    lugar: request && requestPlace(epic.key),
    sobreEpico: !isAboutBugs,
    sobreBugs: isAboutBugs,
    naoContinua: !isAboutBugs && !canReturn(epic.phase),
    bugsAbertos: plural(bugs, "bug aberto", "bugs abertos"),
    semPedido: request === null,
    pedido: request?.key,
    texto: request?.text,
    haAbertas: open > 0,
    abertasNoEpico: plural(open, "pendência aberta", "pendências abertas"),
    documentos: scene.snapshot.documents.length > 0,
  };
}

const RETURNABLE: readonly Phase[] = EPIC_TRANSITIONS.returnToExecution.from;
const canReturn = (phase: Phase): boolean => RETURNABLE.includes(phase);

export function changeValues(scene: OrderScene, epic: Epic | null): Values {
  const phase = epic?.phase;
  const tasks = epic ? active(scene.snapshot.tasks).map((task) => taskLine(scene, task)) : [];
  return {
    epico: epic?.key,
    semEpico: epic === null,
    abertos:
      scene.openEpics.map(({ key, title }) => `${key} (${oneLine(title)})`).join(", ") || "nenhum",
    tarefas: asLines(tasks.length > 0 ? tasks : ["Nenhuma tarefa criada ainda."]),
    plano: epic && documentPathOf(scene, "plano"),
    aceitaTrabalho: phase !== undefined && WORKABLE.includes(phase),
    emConferencia: phase === "conferir",
    depoisDaConferencia: phase === "publicar" || phase === "subir",
    podeVoltar: phase !== undefined && canReturn(phase),
    encerrado: phase === "encerrado",
  };
}
