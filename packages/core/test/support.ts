import { expect } from "vitest";
import {
  type Actor,
  type Bug,
  type CommentAnalysis,
  type Company,
  type Criterion,
  companySchema,
  type DeployStep,
  type DocType,
  type DocumentMeta,
  type Epic,
  type EpicRequest,
  type EpicSnapshot,
  type GitFacts,
  type Pendency,
  type PrComment,
  type PullRequest,
  type Refusal,
  type Release,
  type ReleaseSnapshot,
  type Result,
  type StageTask,
  type Task,
  type TaskFields,
  type TaskState,
} from "../src/index.ts";

export const NOW = "2026-12-28T12:00:00.000Z";
export const EVIDENCE =
  "pnpm test: 118 arquivos, 956 testes, 0 falhas; GET /v1/itens devolveu 200 com 3 itens";

export const you: Actor = { kind: "voce" };
export const system: Actor = { kind: "sistema", name: "importador" };
export const session = (sessionId: string): Actor => ({ kind: "sessao", sessionId });

export const company = (patch: Partial<Company> = {}): Company => ({
  ...companySchema.parse({
    id: "exemplo",
    name: "Exemplo",
    rootPath: "/tmp/exemplo",
    prStandard: { requiredSections: [], guidance: "", forbiddenTerms: [] },
  }),
  ...patch,
});

export const epic = (patch: Partial<Epic> = {}): Epic => ({
  key: "EP-1",
  companyId: "exemplo",
  kind: "normal",
  title: "Épico",
  code: null,
  objective: "",
  track: "completa",
  phase: "executar",
  phaseState: "trabalho",
  round: 1,
  verdict: null,
  verificationFocus: null,
  branchHeads: [],
  window: null,
  createdAt: NOW,
  closedAt: null,
  ...patch,
});

export const globalEpic = (): Epic => epic({ key: "EP-0", kind: "global", title: "Bugs globais" });

export const criterion = (n: number, patch: Partial<Criterion> = {}): Criterion => ({
  n,
  text: `Critério ${n}`,
  howToVerify: "Rodar os testes",
  checked: false,
  evidence: null,
  checkedBySessionId: null,
  checkedAt: null,
  ...patch,
});

export const checked = (n: number, by = "A"): Criterion =>
  criterion(n, { checked: true, evidence: EVIDENCE, checkedBySessionId: by, checkedAt: NOW });

const fields = (): TaskFields => ({
  key: "T-1",
  epicKey: "EP-1",
  title: "Tarefa",
  description: "",
  code: null,
  targets: [],
  criticality: "media",
  priority: null,
  status: "todo",
  order: 1,
  dependsOn: [],
  criteria: [criterion(1)],
  commits: [],
  blockedReason: null,
  ownerSessionId: null,
  agent: null,
  workedSessionIds: [],
  deliveredBySessionId: null,
  deliveryNote: null,
  isFinalValidation: false,
  version: 1,
});

export const task = (patch: Partial<StageTask> = {}): StageTask => ({
  ...fields(),
  type: "etapa",
  ...patch,
});

export const bug = (patch: Partial<Bug> = {}): Bug => ({
  ...fields(),
  key: "B-1",
  title: "Bug",
  type: "bug",
  origin: "epico",
  category: "bug",
  foundInEpicKey: null,
  foundInTaskKey: null,
  reproduced: "sim",
  severityConfirmed: false,
  queued: false,
  waitingOn: null,
  group: null,
  ...patch,
});

export const pendency = (patch: Partial<Pendency> = {}): Pendency => ({
  key: "P-1",
  epicKey: "EP-1",
  kind: "decisao",
  title: "Qual formato?",
  detail: "",
  options: [],
  recommendation: null,
  whoDecides: null,
  blocks: { scope: "inicio" },
  status: "aberta",
  answer: null,
  resolvedAt: null,
  ...patch,
});

export const request = (patch: Partial<EpicRequest> = {}): EpicRequest => ({
  key: "S-1",
  epicKey: "EP-1",
  text: "Revise as pendências",
  status: "aberto",
  createdAt: NOW,
  sessionId: null,
  answer: null,
  answeredAt: null,
  proposals: [],
  discards: [],
  closedAt: null,
  ...patch,
});

export const doc = (type: DocType, patch: Partial<DocumentMeta> = {}): DocumentMeta => ({
  id: `doc-${type}`,
  companyId: "exemplo",
  epicKey: "EP-1",
  releaseKey: null,
  taskKey: null,
  type,
  title: type,
  description: "",
  deliveredToSessionAt: null,
  phase: null,
  round: 1,
  versions: [{ n: 1, createdAt: NOW, actor: session("A"), bytes: 10 }],
  mime: "text/markdown",
  extension: "md",
  ...patch,
});

export const pr = (patch: Partial<PullRequest> = {}): PullRequest => ({
  id: "pr-1",
  epicKey: "EP-1",
  releaseKey: null,
  taskKeys: ["T-1"],
  repo: "api",
  branch: "feat/x",
  baseBranch: "main",
  url: "https://github.com/exemplo/api/pull/1",
  number: 1,
  title: "PR",
  description: "",
  state: "aberto",
  checks: "desconhecido",
  reviewState: "desconhecido",
  hasConflict: false,
  syncedAt: null,
  order: null,
  requires: null,
  comments: [],
  ...patch,
});

export const prComment = (patch: Partial<PrComment> = {}): PrComment => ({
  id: "l1",
  source: "linha",
  replyTo: 1,
  author: "revisora",
  isBot: false,
  body: "Falta conferir o limite.",
  path: "src/login.ts",
  line: 32,
  url: "https://github.com/exemplo/api/pull/1#discussion_r1",
  createdAt: "2026-05-04T09:00:00.000Z",
  analysis: null,
  note: null,
  ...patch,
});

export const analysis = (patch: Partial<CommentAnalysis> = {}): CommentAnalysis => ({
  result: "nao_procede",
  reason: "Já é conferido na rota",
  reply: "A rota já confere.",
  bugKey: null,
  status: "proposta",
  ...patch,
});

export const step = (n: number, patch: Partial<DeployStep> = {}): DeployStep => ({
  epicKey: "EP-1",
  releaseKey: null,
  taskKey: null,
  kind: "passo",
  n,
  title: `Passo ${n}`,
  doneAt: null,
  checkedAt: null,
  checkedBySessionId: null,
  evidence: null,
  ...patch,
});

export const gitFacts = (
  task: Pick<Task, "targets" | "commits">,
  extra: string[] = [],
): GitFacts[] =>
  task.targets.flatMap(({ repo, branch }) => {
    const found = {
      repo,
      branch,
      repoFound: true,
      branchExists: true,
      commitExists: true,
      commitOnBranch: true,
    };
    const hashes = task.commits.filter((commit) => commit.repo === repo).map(({ hash }) => hash);
    return [null, ...hashes, ...extra].map((commit) => ({ ...found, commit }));
  });

export const taskState = (patch: Partial<TaskState> = {}): TaskState => ({
  task: task(),
  epic: epic(),
  company: company(),
  dependencies: [],
  sessionTasks: [],
  pendencies: [],
  documents: [],
  groupTasks: [],
  gitFacts: gitFacts(patch.task ?? task(), ["abcdef1"]),
  ...patch,
});

export const snapshot = (patch: Partial<EpicSnapshot> = {}): EpicSnapshot => ({
  epic: epic(),
  tasks: [],
  pendencies: [],
  documents: [],
  pullRequests: [],
  steps: [],
  roundExecutionSessionIds: [],
  ...patch,
});

export const collectedRefusals: Refusal[] = [];

export function accepted<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`recusado: ${result.code}: ${result.message}`);
  return result.value;
}

export function refused<T>(result: Result<T>, code: string): Refusal {
  if (result.ok) throw new Error(`aceito, mas esperava a recusa ${code}`);
  expect(result.code).toBe(code);
  collectedRefusals.push(result);
  return result;
}

export function expectActionableRefusals(minimum: number): void {
  expect(collectedRefusals.length).toBeGreaterThanOrEqual(minimum);
  for (const refusal of collectedRefusals) {
    expect(refusal.message.trim(), refusal.code).not.toBe("");
    expect(refusal.next, refusal.code).toMatch(/\bflux [a-z]|\/flux:[a-z]|\bna tela\b/);
    expect(refusal.next, refusal.code).toMatch(/^[^\p{Lu}]/u);
  }
}

export const release = (patch: Partial<Release> = {}): Release => ({
  key: "L-1",
  companyId: "exemplo",
  title: "Lote L-1",
  taskKeys: ["B-1"],
  status: "publicar",
  window: null,
  createdAt: NOW,
  closedAt: null,
  ...patch,
});

export const releaseSnapshot = (patch: Partial<ReleaseSnapshot> = {}): ReleaseSnapshot => ({
  release: release(),
  tasks: [],
  pullRequests: [],
  otherReleases: [],
  documents: [],
  steps: [],
  ...patch,
});
