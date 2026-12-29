import {
  BUG_CATEGORIES,
  BUG_PROOFS,
  BUG_SORTS,
  type BugCandidate,
  type BugPage,
  CRITICALITIES,
  type Decision,
  type DocumentMeta,
  type EpicRequest,
  type Event,
  MAX_BUGS_PER_PAGE,
  type Pendency,
  PHASES_COMPLETA,
  pickDocument,
  type Release,
  type RepoUsage,
  SITUATIONS,
  stateLabel,
  TASK_STATUSES,
  type Task,
  type TaskSummary,
} from "@flux/core";
import {
  type Command,
  EPIC,
  flag,
  type Input,
  keyOption,
  matching,
  oneOf,
  PLACE,
  RELEASE,
  REQUEST,
  TASK,
  text,
} from "../args.ts";
import type { Flux } from "../flux.ts";
import {
  documentLine,
  epicLine,
  epicPage,
  openEpics,
  releaseLine,
  releasePage,
  repoLine,
} from "../render/epics.ts";
import { type Answer, oneLine } from "../render/output.ts";
import {
  bugLine,
  eventLine,
  joined,
  pendencyLine,
  pendencyText,
  requestLine,
  requestPage,
  taskLine,
  taskPage,
} from "../render/tasks.ts";
import type {
  EpicDetail,
  EpicWithActions,
  History,
  ReleaseDetail,
  WithActions,
  WorkOrder,
} from "../replies.ts";
import { accept, misuse } from "../stop.ts";
import { DOCUMENT_OPTIONS, docType, documentRequest, placePath } from "./places.ts";

const HISTORY_LINES = 12;

async function listed<T>(
  flux: Flux,
  path: string,
  empty: string,
  line: (item: T) => string,
  query: Record<string, string | undefined> = {},
): Promise<Answer> {
  const { data, next } = await flux.api.read<T[]>(path, query);
  return { data, next, lines: data.length > 0 ? data.map(line) : [empty] };
}

async function overview(flux: Flux): Promise<Answer> {
  const { data, next } = await flux.api.get<EpicWithActions[]>(
    `/empresas/${await flux.api.companyId()}/epicos`,
  );
  const open = openEpics(data);
  return { data, next, lines: open.length > 0 ? open.map(epicLine) : ["Nenhum épico aberto."] };
}

const ORDERS_OF_BUGS: Readonly<Record<string, string>> = {
  conferir: "bugs-conferir",
  publicar: "bugs-publicar",
  subir: "bugs-subir",
};
const ORDER_KEYS: Readonly<
  Record<string, { epico?: number; lote?: number; pedido?: number; bugs?: number }>
> = {
  novo: {},
  bug: { epico: 1 },
  "bugs-globais": { bugs: Infinity },
  "bugs-conferir": { bugs: Infinity },
  "bugs-publicar": { lote: 1 },
  "bugs-subir": { lote: 1 },
  mudar: { epico: 1 },
  pedir: { pedido: 1 },
};
const NEEDS_KEY = new Map([
  ["bugs-publicar", "a chave do lote (L-n)"],
  ["bugs-subir", "a chave do lote (L-n)"],
]);

function readOrder(wanted: string, rest: readonly string[]): Record<string, string> {
  const [first = "", ...others] = rest;
  const fromShortcut = wanted === "bugs" ? ORDERS_OF_BUGS[first] : undefined;
  const nome = fromShortcut ?? (wanted === "bugs" ? "bugs-globais" : wanted);
  const words = fromShortcut ? others : rest;
  const allowed = Object.hasOwn(ORDER_KEYS, nome) ? ORDER_KEYS[nome] : undefined;
  if (!allowed) {
    const names = [...Object.keys(ORDER_KEYS), "bugs"].join(", ");
    throw misuse(`--ordem aceita ${names}, e veio "${wanted}".`, "proximo");
  }
  const keys = {
    epico: words.filter((word) => EPIC.pattern?.test(word)),
    lote: words.filter((word) => RELEASE.pattern?.test(word)),
    pedido: words.filter((word) => REQUEST.pattern?.test(word)),
    bugs: words.filter((word) => /^B-\d+$/.test(word)),
  };
  const known = [...keys.epico, ...keys.lote, ...keys.pedido, ...keys.bugs];
  const strange = words.find((word) => !known.includes(word));
  if (strange !== undefined) {
    throw misuse(`Depois da ordem só entram chaves, e veio "${oneLine(strange, 60)}".`, "proximo");
  }
  for (const kind of ["epico", "lote", "pedido", "bugs"] as const) {
    if (keys[kind].length > (allowed[kind] ?? 0)) {
      throw misuse(`A ordem ${nome} não aceita ${keys[kind].join(" ")}.`, "proximo");
    }
  }
  const missing = NEEDS_KEY.get(nome);
  if (missing && known.length === 0) throw misuse(`Falta ${missing}.`, "proximo");
  return {
    nome,
    ...(keys.epico[0] ? { epico: keys.epico[0] } : {}),
    ...(keys.lote[0] ? { lote: keys.lote[0] } : {}),
    ...(keys.pedido[0] ? { pedido: keys.pedido[0] } : {}),
    ...(keys.bugs.length > 0 ? { bugs: keys.bugs.join(",") } : {}),
  };
}

const orderAnswer = ({ data, next }: { data: WorkOrder; next: string }): Answer => ({
  data,
  next,
  lines: data.text.trimEnd().split("\n"),
  anyLength: true,
});

async function workOrder(flux: Flux, input: Input): Promise<Answer> {
  const named = input.find("ordem");
  if (input.has("novo") && named !== undefined && named !== "novo") {
    throw misuse("--novo e --ordem não andam juntos.", "proximo");
  }
  const order = input.has("novo") ? "novo" : named;
  if (order !== undefined) {
    if (input.find("fase")) throw misuse("--fase não vale com --ordem.", "proximo");
    const query = readOrder(order, input.rest);
    const path = `/empresas/${await flux.api.companyId()}/ordem`;
    return orderAnswer(await flux.api.follow<WorkOrder>(path, query));
  }
  const [word, ...extra] = input.rest;
  if (extra.length > 0 || (word !== undefined && !EPIC.pattern?.test(word))) {
    throw misuse(`Esperava só ${EPIC.label}, e veio "${input.rest.join(" ")}".`, "proximo");
  }
  const epic = word ?? (await flux.api.session())?.epicKey;
  if (epic) {
    const query = { fase: input.find("fase") };
    return orderAnswer(await flux.api.follow<WorkOrder>(`/epicos/${epic}/ordem`, query));
  }
  if (input.find("fase")) throw misuse(`Falta ${EPIC.label}.`, "proximo");
  return overview(flux);
}

async function bugList(flux: Flux, input: Input): Promise<Answer> {
  const named = ["situacao", "criticidade", "categoria", "comprovacao", "repo"];
  const path = `/empresas/${await flux.api.companyId()}/bugs`;
  const isWhole = input.has("tudo");
  if (isWhole && input.find("limite")) {
    throw misuse("--tudo e --limite não andam juntos.", "bug listar");
  }
  const { data, next } = await flux.api.read<BugPage>(path, {
    ...Object.fromEntries([...named, "ordem", "limite"].map((name) => [name, input.find(name)])),
    ...(isWhole ? { limite: String(MAX_BUGS_PER_PAGE) } : {}),
    fila: input.has("fila") ? "1" : undefined,
    espera: input.has("espera") ? "1" : undefined,
    achadoEm: input.find("achado-em"),
    q: input.find("busca"),
  });
  const { bugs, total } = data;
  const count = `Mostrando ${bugs.length} de ${total}. Use os filtros, ou --tudo, até ${MAX_BUGS_PER_PAGE}.`;
  const lines = [...bugs.map(bugLine), ...(total > bugs.length ? [count] : [])];
  return {
    data,
    next,
    lines: lines.length > 0 ? lines : ["Nenhum bug com este filtro."],
    ...(isWhole ? { anyLength: true } : {}),
  };
}

export const readCommands: readonly Command[] = [
  {
    name: "situacao",
    args: [{ ...EPIC, optional: true }],
    run: async (flux, input) => {
      const epic = input.find("epico");
      if (epic === undefined) return overview(flux);
      const { data, next } = await flux.api.read<EpicDetail>(`/epicos/${epic}`);
      return { data, next, lines: epicPage(data, flux.api.sessionId) };
    },
  },
  {
    name: "proximo",
    args: [{ name: "chaves", label: "as chaves", rest: true }],
    options: { fase: oneOf(PHASES_COMPLETA), ordem: text, novo: flag },
    run: workOrder,
  },
  {
    name: "tarefa ver",
    args: [TASK],
    run: async (flux, input) => {
      const path = `/tarefas/${input.get("tarefa")}`;
      const { data, next } = await flux.api.read<Task>(path);
      const history = await flux.api.read<History>(`${path}/eventos`, { limite: "5" });
      return { data, next, lines: taskPage(data, history.data.events), anyLength: true };
    },
  },
  {
    name: "tarefa listar",
    args: [EPIC],
    options: { status: oneOf(TASK_STATUSES), tipo: oneOf(["etapa", "bug"]) },
    run: (flux, input) =>
      listed<TaskSummary>(
        flux,
        `/epicos/${input.get("epico")}/tarefas`,
        "Nenhuma tarefa com este filtro.",
        taskLine,
        { status: input.find("status"), tipo: input.find("tipo") },
      ),
  },
  {
    name: "bug buscar",
    args: [{ name: "texto", label: "o texto entre aspas" }],
    run: async (flux, input) =>
      listed<BugCandidate>(
        flux,
        `/empresas/${await flux.api.companyId()}/bugs/buscar`,
        "Nenhum bug parecido.",
        ({ title, excerpt, ...bug }) =>
          joined(bug.key, bug.epicKey, stateLabel(bug), oneLine(title, 100), oneLine(excerpt, 120)),
        { q: input.get("texto") },
      ),
  },
  {
    name: "bug listar",
    options: {
      situacao: oneOf(SITUATIONS),
      criticidade: oneOf(CRITICALITIES),
      categoria: oneOf(BUG_CATEGORIES),
      comprovacao: oneOf(BUG_PROOFS),
      repo: text,
      fila: flag,
      espera: flag,
      "achado-em": keyOption(EPIC),
      busca: text,
      ordem: matching(
        new RegExp(`^-?(${BUG_SORTS.join("|")})$`),
        `${BUG_SORTS.join(", ")}, com "-" na frente para inverter`,
      ),
      limite: matching(/^[1-9]\d{0,2}$/, "um número de 1 a 500"),
      tudo: flag,
    },
    run: bugList,
  },
  {
    name: "bug fila",
    run: (flux) =>
      listed<TaskSummary>(
        flux,
        "/epicos/EP-0/tarefas",
        'Nenhum bug marcado "corrigir agora".',
        taskLine,
        {
          fila: "1",
        },
      ),
  },
  {
    name: "pendencia listar",
    args: [EPIC],
    options: { abertas: flag },
    run: async (flux, input) => {
      const path = `/epicos/${input.get("epico")}/pendencias`;
      if (!input.has("abertas")) {
        return listed<Pendency>(flux, path, "Nenhuma pendência.", pendencyLine);
      }
      const { data: all, next } = await flux.api.read<Pendency[]>(path);
      const data = all.filter(({ status }) => status === "aberta");
      const lines = data.length > 0 ? data.flatMap(pendencyText) : ["Nenhuma pendência aberta."];
      return { data, next, lines, anyLength: true };
    },
  },
  {
    name: "pedido listar",
    args: [EPIC],
    run: (flux, input) =>
      listed<EpicRequest>(
        flux,
        `/epicos/${input.get("epico")}/pedidos`,
        "Nenhum pedido.",
        requestLine,
      ),
  },
  {
    name: "pedido ver",
    args: [REQUEST],
    run: async (flux, input) => {
      const { data, next } = await flux.api.read<EpicRequest>(`/pedidos/${input.get("pedido")}`);
      return { data, next, lines: requestPage(data), anyLength: true };
    },
  },
  {
    name: "decisao listar",
    args: [EPIC],
    run: (flux, input) =>
      listed<Decision>(
        flux,
        `/epicos/${input.get("epico")}/decisoes`,
        "Nenhuma decisão.",
        ({ key, text: decided, pendencyKey }) => joined(key, oneLine(decided, 300), pendencyKey),
      ),
  },
  {
    name: "doc listar",
    args: [PLACE],
    run: (flux, input) =>
      listed<DocumentMeta>(
        flux,
        `${placePath(input.get("lugar"))}/documentos`,
        "Nenhum documento.",
        documentLine,
      ),
  },
  {
    name: "doc ler",
    args: [PLACE, docType()],
    options: DOCUMENT_OPTIONS,
    run: async (flux, input) => {
      const place = input.get("lugar");
      const { data } = await flux.api.read<DocumentMeta[]>(`${placePath(place)}/documentos`);
      const { id } = accept(pickDocument(data, documentRequest(input), place));
      return documentPath(flux, id);
    },
  },
  {
    name: "historico",
    args: [
      { ...EPIC, name: "chave", label: "a chave (EP-n, T-n ou B-n)", pattern: /^(EP|T|B)-\d+$/ },
    ],
    options: { limite: matching(/^[1-9]\d{0,2}$/, "um número de 1 a 999") },
    run: async (flux, input) => {
      const key = input.get("chave");
      const limit = input.find("limite");
      const { data, next } = await flux.api.read<History>(`${placePath(key)}/eventos`, {
        limite: limit ?? String(HISTORY_LINES),
      });
      const lines = data.events.map((event: Event) => eventLine(event));
      const answer = { data, next, lines: lines.length > 0 ? lines : ["Nenhum evento."] };
      return limit === undefined ? answer : { ...answer, anyLength: true };
    },
  },
  {
    name: "repos",
    args: [PLACE],
    run: (flux, input) =>
      listed<RepoUsage>(
        flux,
        `${placePath(input.get("lugar"))}/repositorios`,
        "Nenhum repositório mexido.",
        repoLine,
      ),
  },
  {
    name: "lote listar",
    run: async (flux) => {
      const { data, next } = await flux.api.get<WithActions<Release>[]>(
        `/empresas/${await flux.api.companyId()}/lotes`,
      );
      return { data, next, lines: data.length > 0 ? data.map(releaseLine) : ["Nenhum lote."] };
    },
  },
  {
    name: "lote ver",
    args: [RELEASE],
    run: async (flux, input) => {
      const { data, next } = await flux.api.read<ReleaseDetail>(`/lotes/${input.get("lote")}`);
      return { data, next, lines: releasePage(data) };
    },
  },
];

export async function documentPath(flux: Flux, id: string): Promise<Answer> {
  const { data, next } = await flux.api.read<DocumentMeta & { path: string }>(`/documentos/${id}`);
  return { data, next, lines: [data.path] };
}
