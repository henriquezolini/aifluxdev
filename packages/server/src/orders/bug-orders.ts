import {
  type Bug,
  type BugQueue,
  type BugVerification,
  type Company,
  CRITICALITY_LABELS,
  commitGuide,
  type DocumentMeta,
  inPublicationOrder,
  type LeftOut,
  type ReleaseSnapshot,
  releaseStepOrder,
  sameGroup,
  stepsOfKind,
  suggestedBranch,
  type Task,
  tasksInProgress,
  whyRefused,
} from "@flux/core";
import { coordinationText, prStandardText, type TitleExample, workRules } from "./blocks.ts";
import { stepLines } from "./epic-orders.ts";
import {
  asLines,
  joined,
  lastDocument,
  leftValues,
  NOT_WRITTEN,
  type OrderScene,
  oneLine,
  plural,
} from "./scene.ts";
import { fillFile, type Values } from "./template.ts";

const exampleOf = (scene: OrderScene, bug: Task | undefined): TitleExample => ({
  type: "fix",
  code: bug?.code ?? bug?.key ?? scene.snapshot.epic.key,
  title: oneLine(bug?.title ?? "assunto"),
});

export const leftOut = (left: readonly LeftOut[]): string[] =>
  left.map(({ key, reason }) => `${key} ${oneLine(reason)}`);

const branchesOf = (task: Task): string =>
  task.targets.map(({ repo, branch }) => `${repo}: ${branch}`).join(", ");

function guidePath(scene: OrderScene, bug: Task, documents: DocumentMeta[]): string {
  const mates = scene.snapshot.tasks.filter((other) => sameGroup(bug, other));
  const find = (keys: string[]) =>
    lastDocument(documents, "roteiro-deploy", ({ taskKey }) => keys.includes(taskKey ?? ""));
  const found = find([bug.key]) ?? find(mates.map(({ key }) => key));
  return found ? scene.pathOf(found) : NOT_WRITTEN;
}

const guideOf = (scene: OrderScene, bug: Task): string =>
  guidePath(scene, bug, scene.snapshot.documents);

function bugLine(bug: Bug, ...extra: (string | null | false | undefined)[]): string {
  return joined(
    bug.key,
    CRITICALITY_LABELS[bug.criticality],
    oneLine(bug.title),
    bug.group !== null && `grupo ${oneLine(bug.group)}`,
    ...extra,
  );
}

export function fixValues(scene: OrderScene, queue: BugQueue): Values {
  const { snapshot, company, events, sessionId } = scene;
  const { own, left } = tasksInProgress(queue.running, snapshot.sessions, sessionId, scene.now);
  const isOwn = (bug: Bug) => own.includes(bug);
  const running = [...own, ...queue.running.filter((bug) => !isOwn(bug))];
  const line = (bug: Bug) => {
    const refused = whyRefused(bug.key, events);
    return bugLine(
      bug,
      bug.dependsOn.length > 0 && `depende de ${bug.dependsOn.join(", ")}`,
      branchesOf(bug) || `branch ${suggestedBranch(snapshot.epic, company, bug)}`,
      bug.status === "doing" &&
        (isOwn(bug)
          ? `já está com esta conversa${bug.agent === null ? "" : `, no agente ${bug.agent}`}: comece por ele`
          : "em andamento em outra conversa"),
      refused && `voltou: ${oneLine(refused)}`,
    );
  };
  return {
    bugs: asLines([...running, ...queue.ready].map(line)),
    haFora: queue.left.length > 0,
    fora: asLines(leftOut(queue.left)),
    ...leftValues(left),
    commit: commitGuide(company, exampleOf(scene, running[0] ?? queue.ready[0])),
    coordenar: coordinationText(scene, "corrigir", "bugs"),
    oTeste: fillFile("o-teste-e-seu", {}),
    regrasDeTrabalho: workRules(scene, "B-n"),
  };
}

export function verifyValues(scene: OrderScene, found: BugVerification): Values {
  const left = [
    ...leftOut(found.left),
    ...found.worked.map(({ key }) => `${key} foi corrigido por esta conversa: é de outra`),
  ];
  return {
    bugs: asLines(
      found.now.map((bug) => bugLine(bug, branchesOf(bug), `roteiro: ${guideOf(scene, bug)}`)),
    ),
    haMais: found.remaining > 0,
    restantes:
      found.remaining > 0 &&
      `Esta conversa confere ${found.now.length}. ${found.remaining === 1 ? "Falta 1" : `Faltam ${found.remaining}`} para a próxima conversa.`,
    haFora: left.length > 0,
    fora: asLines(left),
    coordenar: coordinationText(scene, "conferir", "bugs"),
    oTeste: fillFile("refazer-o-teste", {}),
  };
}

const bugsOf = ({ release, tasks }: ReleaseSnapshot): Bug[] =>
  inPublicationOrder(tasks.filter(({ key }) => release.taskKeys.includes(key))) as Bug[];

function stepOrderOf(bugs: Bug[]): string {
  const ordered = releaseStepOrder(bugs, Object.fromEntries(bugs.map(({ key }) => [key, [key]])));
  return (ordered.ok ? ordered.value : bugs.map(({ key }) => key)).join(", ");
}

export function publishReleaseValues(
  scene: OrderScene,
  company: Company,
  release: ReleaseSnapshot,
): Values {
  const bugs = bugsOf(release);
  return {
    lote: release.release.key,
    bugs: bugs.map((bug) => ({
      linha: bugLine(
        bug,
        branchesOf(bug) || "sem branch registrada",
        plural(bug.commits.length, "commit", "commits"),
        bug.dependsOn.length > 0 && `depende de ${bug.dependsOn.join(", ")}`,
      ),
      roteiro: guideOf(scene, bug),
    })),
    ordemDosPassos: stepOrderOf(bugs),
    antesDoPush: fillFile("antes-do-push", {
      principal: company.mainBranch,
      conflito: "pare e registre com flux pendencia criar, com as opções",
      falha: "registre a pendência: a correção exige que eu devolva o bug, na tela",
    }),
    padraoDePr: prStandardText(company, exampleOf(scene, bugs[0])),
  };
}

export function deployReleaseValues(scene: OrderScene, state: ReleaseSnapshot): Values {
  const script = stepsOfKind(state.steps, "passo");
  const current = script.find((step) => step.checkedAt === null);
  const bugs = bugsOf(state);
  const owner = bugs.find(({ key }) => key === current?.taskKey);
  const after = script.filter((step) => step.n > (current?.n ?? 0));
  const isLastOfBug = !after.some(({ taskKey }) => taskKey === owner?.key);
  const repos = [...new Set(bugs.flatMap(({ targets }) => targets.map(({ repo }) => repo)))];
  return {
    lote: state.release.key,
    janela: state.release.window?.trim().replace(/\.$/, ""),
    passos: asLines(stepLines(state.steps)),
    passo: current?.n,
    bug: owner?.key,
    roteiro: owner ? guideOf(scene, owner) : NOT_WRITTEN,
    ultimoDoBug: isLastOfBug,
    naoUltimoDoBug: !isLastOfBug,
    ultimo: after.length === 0,
    naoUltimo: after.length > 0,
    repositorios: repos.join(", ") || "nenhum registrado",
  };
}
