import {
  type Action,
  bugQueue,
  bugsToVerify,
  type DocumentMeta,
  describeWait,
  firstStepOfOrder,
  nextAction,
  nextReleaseAction,
  RELEASE_STATUS_LABELS,
  REQUEST_STATUS_LABELS,
  type ReleaseSnapshot,
  SESSION_ROLE_NAMES,
  type Session,
} from "@flux/core";
import { commonBlocks, copyFolder, epicTitle, referencesOf } from "./blocks.ts";
import {
  deployReleaseValues,
  fixValues,
  leftOut,
  publishReleaseValues,
  verifyValues,
} from "./bug-orders.ts";
import { changeValues, phaseOrder, phaseValues, requestValues } from "./epic-orders.ts";
import { claudeAction, joined, type OrderRequest, type OrderScene, oneLine } from "./scene.ts";
import { fillFile, type Values } from "./template.ts";

export type BuiltOrder = {
  text: string;
  next: string;
  nextActions: Action[];
  role: Session["role"] | null;
  links: boolean;
  references: DocumentMeta[];
};

type Plan = {
  name: string;
  title: string;
  role: Session["role"] | null;
  roleName?: string;
  values: Values;
  next: string;
  links?: boolean;
  isAlone?: boolean;
  action?: Action;
};

const ALERTED = ["planejar", "conferir", "publicar", "conferir_bugs", "publicar_lote"];

function compose(scene: OrderScene, plan: Plan, nextActions: Action[]): BuiltOrder {
  const { name, title, role, values, next, action, links = true, isAlone = false } = plan;
  const working = action && ALERTED.includes(action.code) ? action.working : undefined;
  const roleName = plan.roleName ?? SESSION_ROLE_NAMES[role ?? "livre"];
  const references = isAlone ? [] : referencesOf(scene);
  const common = commonBlocks(scene, joined(title, `você é: ${roleName}`), {
    shown: references,
    otherConversation:
      scene.sessionId !== null && working !== undefined && working.sessionId !== scene.sessionId,
  });
  const text = fillFile(name, { ...common, ...values });
  return { text, next, nextActions, role, links, references };
}

function sentence(
  title: string,
  text: string,
  next: string,
  nextActions: Action[],
  { role = null, links = true }: Partial<Pick<BuiltOrder, "role" | "links">> = {},
): BuiltOrder {
  return { text: `${title}: ${text}`, next, nextActions, role, links, references: [] };
}

const needsNewConversation = (title: string, why: string, command: string, actions: Action[]) =>
  sentence(
    title,
    `esta conversa não pode conferir, porque ${why}; peça para abrir uma conversa nova e digitar ${command}.`,
    `peça para abrir uma conversa nova e digitar ${command}`,
    actions,
    { links: false },
  );

function ofPhase(scene: OrderScene, actions: Action[]): BuiltOrder {
  const { snapshot, sessionId } = scene;
  const { epic, roundExecutionSessionIds } = snapshot;
  const title = epicTitle(epic);
  const action = claudeAction(actions);
  if (!action) {
    const wait =
      describeWait(actions, epic.key) ??
      `o épico está encerrado e não há nada a fazer; para mudar algo, eu o reabro na tela, em ${epic.key}.`;
    return sentence(title, wait, firstStepOfOrder(actions, epic.key), actions);
  }
  if (action.code === "conferir" && roundExecutionSessionIds.includes(sessionId ?? "")) {
    const why = `executou tarefas da rodada ${epic.round}`;
    return needsNewConversation(title, why, `/flux:seguir ${epic.key}`, actions);
  }
  const { name, role } = phaseOrder(action);
  const values = phaseValues(scene, action);
  const next = firstStepOfOrder(actions, epic.key);
  return compose(scene, { name, title, role, values, next, action }, actions);
}

function fixBugs(scene: OrderScene, actions: Action[], wanted: string[]): BuiltOrder {
  const { snapshot, company } = scene;
  const title = epicTitle(snapshot.epic);
  const queue = bugQueue(snapshot, company, wanted);
  const first = queue.running[0] ?? queue.ready[0];
  if (!first) {
    const why =
      queue.left.length > 0
        ? `. Fora da fila: ${leftOut(queue.left).join("; ")}`
        : '; para pôr um bug na fila, eu marco "corrigir agora" na tela, em Bugs globais';
    return sentence(title, `não há bug para corrigir agora${why}.`, "flux bug listar", actions, {
      role: "executar",
    });
  }
  const values = fixValues(scene, queue);
  const next = `flux tarefa ver ${first.key}`;
  return compose(scene, { name: "bugs-globais", title, role: "executar", values, next }, actions);
}

function verifyBugs(scene: OrderScene, actions: Action[], wanted: string[]): BuiltOrder {
  const title = epicTitle(scene.snapshot.epic);
  const found = bugsToVerify(scene.snapshot.tasks, scene.sessionId, wanted);
  const first = found.now[0];
  if (!first && found.worked.length > 0) {
    const why = `corrigiu ${found.worked.map(({ key }) => key).join(", ")}`;
    return needsNewConversation(title, why, "/flux:bugs conferir", actions);
  }
  if (!first) {
    const why = found.left.length > 0 ? `: ${leftOut(found.left).join("; ")}` : "";
    return sentence(
      title,
      `não há bug aguardando conferência${why}.`,
      "flux bug listar --status review",
      actions,
      { role: "conferir" },
    );
  }
  const plan: Plan = {
    name: "bugs-conferir",
    title,
    role: "conferir",
    values: verifyValues(scene, found),
    next: `flux tarefa ver ${first.key}`,
  };
  const action = actions.find(({ code }) => code === "conferir_bugs");
  return compose(scene, action ? { ...plan, action } : plan, actions);
}

type ReleaseOrder = "bugs-publicar" | "bugs-subir";

function ofRelease(scene: OrderScene, state: ReleaseSnapshot, wanted?: ReleaseOrder): BuiltOrder {
  const { release } = state;
  const actions = nextReleaseAction(state, scene.snapshot.sessions, scene.now);
  const title = joined(release.key, oneLine(release.title));
  const action = claudeAction(actions);
  const next = firstStepOfOrder(actions, release.key);
  const role = wanted === "bugs-publicar" ? "publicar" : "subir";
  if (!action) {
    const wait =
      describeWait(actions, release.key) ?? "o lote está encerrado; não há nada a fazer.";
    return sentence(title, wait, next, actions, { role });
  }
  const name: ReleaseOrder = action.code === "publicar_lote" ? "bugs-publicar" : "bugs-subir";
  if (wanted !== undefined && wanted !== name) {
    const command = `flux proximo --ordem ${name} ${release.key}`;
    const status = RELEASE_STATUS_LABELS[release.status];
    return sentence(
      title,
      `o lote está em ${status}, e a ordem de agora é ${command}.`,
      command,
      actions,
      { role },
    );
  }
  const isPublishing = name === "bugs-publicar";
  const values = isPublishing
    ? publishReleaseValues(scene, scene.company, state)
    : deployReleaseValues(scene, state);
  return compose(
    scene,
    { name, title, role: isPublishing ? "publicar" : "subir", values, next, action },
    actions,
  );
}

function ofGlobal(scene: OrderScene, actions: Action[]): BuiltOrder {
  const { snapshot, now } = scene;
  const action = claudeAction(actions);
  if (action?.code === "corrigir_bugs") return fixBugs(scene, actions, []);
  if (action?.code === "conferir_bugs") return verifyBugs(scene, actions, []);
  const release = snapshot.releases.find((item) =>
    claudeAction(nextReleaseAction(item, snapshot.sessions, now)),
  );
  if (release) return ofRelease(scene, release);
  const wait = describeWait(actions, "Bugs globais");
  if (!wait) return fixBugs(scene, actions, []);
  return sentence(epicTitle(snapshot.epic), wait, firstStepOfOrder(actions, "EP-0"), actions);
}

const withoutLink = { role: null, links: false, isAlone: true } as const;

function named(scene: OrderScene, request: OrderRequest, actions: Action[]): BuiltOrder {
  const { company, snapshot, openEpics } = scene;
  const { nome, bugs = [], release } = request;
  switch (nome) {
    case "novo": {
      const title = joined(company.name, "épico novo");
      const roleName = SESSION_ROLE_NAMES.planejar;
      const next = "flux arquivo novo objetivo.md";
      return compose(scene, { ...withoutLink, name: nome, title, roleName, values: {}, next }, []);
    }
    case "bug": {
      const epic = openEpics.find(({ key }) => key === scene.sessionEpicKey);
      const abertos = openEpics.map(({ key, title }) => `${key} (${oneLine(title)})`).join(", ");
      const values = {
        epico: epic?.key,
        semEpico: epic === undefined,
        abertos: abertos || "nenhum",
        copia: copyFolder(company, "conferencia"),
      };
      const title = joined(company.name, "bug");
      const roleName = "quem registra o bug";
      const next = 'flux bug buscar "palavras do problema"';
      return compose(scene, { ...withoutLink, name: nome, title, roleName, values, next }, actions);
    }
    case "mudar": {
      const roleName = "quem registra a mudança";
      if (request.epico === undefined) {
        const title = joined(company.name, "mudança pedida");
        const values = changeValues(scene, null);
        const next = "flux proximo --ordem mudar EP-n";
        return compose(scene, { ...withoutLink, name: nome, title, roleName, values, next }, []);
      }
      const { epic } = snapshot;
      const plan = {
        name: nome,
        title: epicTitle(epic),
        role: null,
        roleName,
        values: changeValues(scene, epic),
        next: `flux situacao ${epic.key}`,
      };
      return compose(scene, plan, actions);
    }
    case "pedir": {
      const roleName = "quem atende um pedido meu";
      const { request: asked } = request;
      if (!asked) {
        const title = joined(company.name, "pedido sobre um épico");
        const values = requestValues(scene, null);
        const next = "flux proximo --ordem pedir S-n";
        return compose(scene, { ...withoutLink, name: nome, title, roleName, values, next }, []);
      }
      const title = joined(asked.key, epicTitle(snapshot.epic));
      if (asked.status !== "aberto") {
        const status = REQUEST_STATUS_LABELS[asked.status].toLowerCase();
        return sentence(
          title,
          `este pedido já está ${status}; para reler, flux pedido ver ${asked.key}. Para pedir mais, eu faço um pedido novo.`,
          `flux pedido ver ${asked.key}`,
          actions,
          { links: false },
        );
      }
      const values = requestValues(scene, asked);
      const next = `flux situacao ${asked.epicKey}`;
      return compose(scene, { name: nome, title, role: null, roleName, values, next }, actions);
    }
    case "bugs-conferir":
      return verifyBugs(scene, actions, bugs);
    case "bugs-publicar":
    case "bugs-subir":
      if (!release) throw new Error(`A ordem ${nome} precisa do lote.`);
      return ofRelease(scene, release, nome);
    default:
      return fixBugs(scene, actions, bugs);
  }
}

export function buildOrder(scene: OrderScene, request: OrderRequest = {}): BuiltOrder {
  const { snapshot, now } = scene;
  const actions = nextAction(snapshot, now);
  if (request.nome !== undefined) return named(scene, request, actions);
  return snapshot.epic.kind === "global" ? ofGlobal(scene, actions) : ofPhase(scene, actions);
}
