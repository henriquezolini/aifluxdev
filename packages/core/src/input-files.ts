import {
  bugInputSchema,
  epicStepsSchema,
  type InputOf,
  type InputSchema,
  parseInput,
  pendencyInputSchema,
  releaseStepsSchema,
  taskBatchSchema,
  taskEditSchema,
} from "./commands.ts";
import { type Result, refuse } from "./result.ts";

type Field = string | { name: string; fields: Fields };
type Fields = { readonly [portuguese: string]: Field };
type InputFile = {
  schema: InputSchema;
  fields: Fields;
  list?: string;
  example: unknown;
  notes: readonly string[];
};

const TASK_FIELDS = {
  titulo: "title",
  descricao: "description",
  codigo: "code",
  criticidade: "criticality",
  dependeDe: "dependsOn",
  destinos: { name: "targets", fields: { repo: "repo", branch: "branch" } },
  criterios: { name: "criteria", fields: { texto: "text", comoVerificar: "howToVerify" } },
} as const satisfies Fields;

const STEP_FIELDS = { tipo: "kind", titulo: "title", bug: "taskKey" } as const satisfies Fields;

const CRITERION = { texto: "Exporta em CSV", comoVerificar: "pnpm test e abrir o arquivo" };

export const INPUT_FILES = {
  tarefas: {
    schema: taskBatchSchema,
    list: "tarefas",
    fields: {
      tarefas: {
        name: "tasks",
        fields: {
          ...TASK_FIELDS,
          tipo: "type",
          prioridade: "priority",
          validacaoFinal: "isFinalValidation",
        },
      },
    },
    example: [
      {
        titulo: "Gerar o arquivo",
        descricao: "O que muda, padrão a seguir e testes",
        destinos: [{ repo: "api", branch: "feat/TS-1-exportar" }],
        criterios: [CRITERION],
      },
      {
        titulo: "Validar o conjunto",
        dependeDe: ["#1"],
        validacaoFinal: true,
        criterios: [CRITERION],
      },
    ],
    notes: [
      "Obrigatórios: titulo e criterios, cada um com texto e comoVerificar.",
      "Opcionais: descricao, codigo, criticidade (critica, alta, media, baixa), prioridade (1 a 4), destinos, dependeDe, validacaoFinal.",
      'dependeDe aceita T-n ou "#n", a n-ésima tarefa do arquivo. A última valida o conjunto, com validacaoFinal.',
    ],
  },
  tarefa: {
    schema: taskEditSchema.omit({ version: true }),
    fields: { ...TASK_FIELDS, ordem: "order" },
    example: { titulo: "Gerar o arquivo CSV", criterios: [CRITERION] },
    notes: [
      "Só os campos que mudam: titulo, descricao, codigo, criticidade, ordem, destinos, dependeDe, criterios.",
      "criterios e destinos substituem a lista inteira e só mudam com a tarefa em A fazer.",
    ],
  },
  bug: {
    schema: bugInputSchema,
    fields: {
      ...TASK_FIELDS,
      prioridade: "priority",
      categoria: "category",
      aconteceNaPrincipal: "happensOnMain",
      vistoSoNoCodigo: "seenOnlyInCode",
      achadoNaTarefa: "foundInTaskKey",
      gravidadeConfirmada: "severityConfirmed",
      esperando: "waitingOn",
      grupo: "group",
    },
    example: {
      titulo: "Exportação sai sem o cabeçalho",
      descricao: "Problema, onde (arquivo:linha), como reproduzir e correção sugerida",
      criticidade: "media",
      categoria: "bug",
      aconteceNaPrincipal: true,
      vistoSoNoCodigo: false,
      criterios: [CRITERION],
    },
    notes: [
      "aconteceNaPrincipal: a falha acontece na branch principal, sem o código do épico? true é global, false é do épico, null é não conferido.",
      "criticidade: critica, alta, media, baixa. categoria: bug ou seguranca.",
      "Opcionais: codigo, prioridade, destinos, dependeDe, achadoNaTarefa, gravidadeConfirmada, esperando, grupo.",
    ],
  },
  pendencia: {
    schema: pendencyInputSchema,
    fields: {
      tipo: "kind",
      titulo: "title",
      detalhe: "detail",
      opcoes: "options",
      recomendacao: "recommendation",
      quemDecide: "whoDecides",
      bloqueia: { name: "blocks", fields: { escopo: "scope", ref: "ref", nota: "note" } },
    },
    example: {
      tipo: "decisao",
      titulo: "Qual separador usar?",
      detalhe: "O arquivo é aberto em planilha",
      opcoes: ["ponto e vírgula", "vírgula"],
      recomendacao: "ponto e vírgula",
      bloqueia: { escopo: "inicio" },
    },
    notes: [
      "tipo: decisao, pergunta ou dependencia (de terceiros).",
      "bloqueia.escopo: inicio, tarefa (com a chave em ref), publicacao, subida ou nada.",
    ],
  },
  passos: {
    schema: epicStepsSchema,
    list: "passos",
    fields: { passos: { name: "steps", fields: STEP_FIELDS } },
    example: [
      { tipo: "preparo", titulo: "Avisar o grupo" },
      { tipo: "passo", titulo: "Subir a api" },
    ],
    notes: [
      'Em lote, cada item diz o bug dono: { "tipo": "passo", "titulo": "...", "bug": "B-1" }.',
    ],
  },
  passosDoLote: {
    schema: releaseStepsSchema,
    list: "passos",
    fields: { passos: { name: "steps", fields: STEP_FIELDS } },
    example: [{ tipo: "passo", titulo: "Subir a api", bug: "B-1" }],
    notes: ["Cada item diz o bug dono."],
  },
} as const satisfies Record<string, InputFile>;

export type InputFileName = keyof typeof INPUT_FILES;
export type InputFileOf<Name extends InputFileName> = InputOf<(typeof INPUT_FILES)[Name]["schema"]>;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function toModel(value: unknown, fields: Fields): unknown {
  if (Array.isArray(value)) return value.map((item) => toModel(item, fields));
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      const field = Object.hasOwn(fields, key) ? fields[key] : undefined;
      if (field === undefined) return [key, item];
      if (typeof field === "string") return [field, item];
      return [field.name, toModel(item, field.fields)];
    }),
  );
}

function toFile(path: readonly PropertyKey[], fields: Fields): string {
  let current = fields;
  return path
    .map((step) => {
      if (typeof step === "number") return step + 1;
      const known = Object.entries(current).find(
        ([, field]) => (typeof field === "string" ? field : field.name) === step,
      );
      if (known && typeof known[1] !== "string") current = known[1].fields;
      return known?.[0] ?? String(step);
    })
    .join(".");
}

function asList(value: unknown, list: string): unknown {
  if (Array.isArray(value)) return { [list]: value };
  return isObject(value) && !Object.hasOwn(value, list) ? { [list]: [value] } : value;
}

export function readInputFile<Name extends InputFileName>(
  name: Name,
  text: string,
  command: string,
): Result<InputFileOf<Name>> {
  const { schema, fields, list }: InputFile = INPUT_FILES[name];
  const help = `corrija o arquivo e repita. O formato está em: flux ajuda ${command}`;
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    return refuse(
      "json_invalido",
      `O arquivo não é um JSON válido: ${(error as Error).message}.`,
      help,
    );
  }
  const input = toModel(list === undefined ? data : asList(data, list), fields);
  const parsed = parseInput(schema, input, (path) => toFile(path, fields));
  if (parsed.ok) return parsed as Result<InputFileOf<Name>>;
  return { ...parsed, next: help };
}
