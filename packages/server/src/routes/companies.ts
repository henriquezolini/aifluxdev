import {
  bugQuerySchema,
  companyDocumentInputSchema,
  companyDraftInputSchema,
  companyEditSchema,
  companyInputSchema,
  epicInputSchema,
  nextStepOfEpics,
  ok,
  parseInput,
  queueBatchSchema,
  refuse,
  workOrderQuerySchema,
} from "@flux/core";
import { readEpicForm } from "../http/epic-form.ts";
import { nextOfDraft } from "../http/next-step.ts";
import { route } from "../http/route.ts";
import { listBugs, searchBugs, summarizeBugs } from "../services/bugs.ts";
import {
  addCompany,
  archive,
  changeCompany,
  homeOf,
  inspectFolder,
  listedCompanies,
  resolveCompany,
  restore,
  toolsOf,
} from "../services/companies.ts";
import { findCompany } from "../services/context.ts";
import {
  addCompanyDocument,
  listCompanyDocuments,
  startCompanyDraft,
} from "../services/documents.ts";
import { addEpic, addEpicWithReferences, listEpics } from "../services/epics.ts";
import { queueBugs } from "../services/tasks.ts";
import { namedOrder, prStandard } from "../services/work-order.ts";

const CREATE_COMPANY = 'flux empresa criar --nome "nome" --pasta caminho';

export const companyRoutes = [
  route.get(
    "/empresas",
    "Lista as empresas, sem as arquivadas",
    ({ ctx }) => ok(listedCompanies(ctx)),
    ([first]) => (first ? `flux situacao --empresa ${first.id}` : CREATE_COMPANY),
  ),
  route.create(
    "/empresas",
    "Cadastra a empresa e cria o EP-0, a visão geral, as regras e o guia de testes. A pasta precisa existir",
    async ({ ctx, scope, body }) => {
      const input = await body(companyInputSchema);
      return input.ok ? addCompany(ctx, scope, input.value) : input;
    },
    ({ company }) =>
      `descreva a empresa: flux doc empresa editar visao-geral --empresa ${company.id}`,
  ),
  route.get(
    "/empresas/resolver",
    "Empresa cuja pasta contém `cwd`; vale a mais específica",
    ({ ctx, query }) => {
      const cwd = query("cwd");
      if (cwd) return resolveCompany(ctx, cwd);
      return refuse(
        "dados_invalidos",
        "Falta a pasta em ?cwd=.",
        "rode de dentro da pasta da empresa: flux situacao",
      );
    },
  ),
  route.get("/empresas/:c", "Uma empresa", ({ ctx, param }) => findCompany(ctx, param("c"))),
  route.patch("/empresas/:c", "Edita a empresa. Só você", async ({ ctx, scope, param, body }) => {
    const edit = await body(companyEditSchema);
    return edit.ok ? changeCompany(ctx, scope, param("c"), edit.value) : edit;
  }),
  route.post(
    "/empresas/:c/arquivar",
    "Tira a empresa das listas; os dados ficam. Só você",
    ({ ctx, scope, param }) => archive(ctx, scope, param("c")),
  ),
  route.post(
    "/empresas/:c/restaurar",
    "Traz de volta a empresa arquivada. Só você",
    ({ ctx, scope, param }) => restore(ctx, scope, param("c")),
  ),
  route.get(
    "/empresas/:c/ferramentas",
    "Se o `gh` está autenticado e onde o plugin do Claude Code está instalado",
    ({ ctx, param }) => toolsOf(ctx, param("c")),
    () => "confira pelo comando: flux plugin estado",
  ),
  route.get(
    "/pastas",
    "Diz se a pasta em `caminho` existe, se está vazia e quantos repositórios tem",
    ({ query }) => inspectFolder(query("caminho") ?? ""),
    () => CREATE_COMPANY,
  ),
  route.get(
    "/empresas/:c/inicio",
    "Suas ações, o que espera terceiros, épicos parados e sessões ativas",
    ({ ctx, param }) => homeOf(ctx, param("c")),
  ),
  route.get(
    "/empresas/:c/documentos",
    "Documentos da empresa: `visao-geral`, `regras` e `guia-testes`",
    ({ ctx, param }) => listCompanyDocuments(ctx, param("c")),
    () => "flux doc empresa ler regras",
  ),
  route.create(
    "/empresas/:c/documentos",
    "Grava documento da empresa, de `content` ou de `draft`; repetir cria versão nova",
    async ({ ctx, scope, param, body }) => {
      const input = await body(companyDocumentInputSchema);
      return input.ok ? addCompanyDocument(ctx, scope, param("c"), input.value) : input;
    },
  ),
  route.post(
    "/empresas/:c/documentos/rascunho",
    "Abre o rascunho de um documento da empresa e devolve o caminho. Sessão",
    async ({ ctx, scope, param, body }) => {
      const input = await body(companyDraftInputSchema);
      return input.ok ? startCompanyDraft(ctx, scope, param("c"), input.value) : input;
    },
    nextOfDraft,
  ),
  route.get(
    "/empresas/:c/epicos",
    "Épicos, cada um com `nextActions`",
    ({ ctx, param }) => listEpics(ctx, param("c")),
    nextStepOfEpics,
  ),
  route.create(
    "/empresas/:c/epicos",
    "Cria um épico em `planejar`. Vindo de sessão, liga a sessão a ele",
    async ({ ctx, scope, param, body }) => {
      const input = await body(epicInputSchema);
      return input.ok ? addEpic(ctx, scope, param("c"), input.value) : input;
    },
  ),
  route.upload(
    "/empresas/:c/epicos/com-referencias",
    "Cria um épico com arquivos, tudo ou nada: `multipart/form-data` com `epico` (JSON), `arquivo` e, na mesma ordem, `descricao`",
    async ({ ctx, scope, param, form }) => {
      const sent = await form();
      if (!sent.ok) return sent;
      const read = await readEpicForm(sent.value);
      if (!read.ok) return read;
      return addEpicWithReferences(ctx, scope, param("c"), read.value.epic, read.value.files);
    },
  ),
  route.get(
    "/empresas/:c/bugs/buscar",
    "Até 5 bugs parecidos com `q`, com trecho, menos o de `exceto`",
    ({ ctx, param, query }) => searchBugs(ctx, param("c"), query("q") ?? "", query("exceto")),
    ([first]) =>
      first
        ? `compare: flux tarefa ver ${first.key}`
        : "registre: flux bug criar --arquivo bug.json",
  ),
  route.get(
    "/empresas/:c/bugs",
    "Bugs globais em páginas de `limite`, a partir do `cursor`. Filtros `situacao`, `criticidade`, `categoria`, `comprovacao`, `repo`, `fila`, `espera`, `lote`, `achadoEm` e `q`; `ordem` por coluna. O que está em produção só vem com `situacao=concluido`, e o descartado, com `situacao=descartado`",
    ({ ctx, param, queries }) => {
      const query = parseInput(bugQuerySchema, queries());
      return query.ok ? listBugs(ctx, param("c"), query.value) : query;
    },
    ({ bugs: [first] }) => (first ? `flux tarefa ver ${first.key}` : "flux bug listar"),
  ),
  route.get(
    "/empresas/:c/bugs/resumo",
    "Contagens dos bugs globais: os números do topo da tela e, em cada filtro, por criticidade, categoria, repositório e situação",
    ({ ctx, param }) => summarizeBugs(ctx, param("c")),
    () => "flux bug listar",
  ),
  route.post(
    "/empresas/:c/bugs/fila",
    'Marca ou desmarca "corrigir agora" em vários bugs; cada um tem o seu resultado. Só você',
    async ({ ctx, scope, param, body }) => {
      const input = await body(queueBatchSchema);
      return input.ok ? queueBugs(ctx, scope, param("c"), input.value) : input;
    },
  ),
  route.get(
    "/empresas/:c/ordem",
    "Ordem de trabalho pelo `nome`, com `lote`, `epico` ou `pedido` quando preciso. Liga a sessão ao épico, menos em `novo` e `bug`",
    ({ ctx, scope, param, queries }) => {
      const query = parseInput(workOrderQuerySchema, queries());
      return query.ok ? namedOrder(ctx, scope, param("c"), query.value) : query;
    },
    ({ next }) => next,
  ),
  route.get(
    "/empresas/:c/padrao-de-pr",
    "Como escrever o PR, o mesmo texto das ordens de publicação. `epico` dá o exemplo de título",
    ({ ctx, param, query }) => prStandard(ctx, param("c"), query("epico")),
    () => "escreva a descrição em um arquivo e valide: flux pr conferir --arquivo corpo.md",
  ),
];
