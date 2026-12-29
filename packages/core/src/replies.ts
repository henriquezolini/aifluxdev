import type { InstalledPlugin } from "./claude-plugin.ts";
import type { EpicDecisions } from "./epic-decisions.ts";
import type { Decision } from "./model/decision.ts";
import type { DeployStep } from "./model/deploy-step.ts";
import type { DocumentMeta } from "./model/document.ts";
import type { Epic } from "./model/epic.ts";
import type { EpicRequest } from "./model/epic-request.ts";
import type { Event } from "./model/event.ts";
import type { OracleConversation, OracleMessage } from "./model/oracle.ts";
import type { Pendency } from "./model/pendency.ts";
import type { PullRequest } from "./model/pull-request.ts";
import type { Release } from "./model/release.ts";
import type { Session } from "./model/session.ts";
import type { Timestamp } from "./model/shared.ts";
import type { Task } from "./model/task.ts";
import type { Action, NextActionSnapshot } from "./next-action.ts";
import type { OracleProgress } from "./oracle-stream.ts";
import type { PhaseTrail } from "./phase-trail.ts";
import type { ReleaseView } from "./release-view.ts";
import type { Missing } from "./result.ts";
import type { Situation } from "./situation.ts";

export type LiveEvent = Pick<Event, "id" | "type" | "epicKey" | "taskKey">;
export type EpicSummary = Epic & { nextActions: Action[]; openBugs: number };
export type EpicDetail = Omit<NextActionSnapshot, "releases"> &
  Pick<EpicDecisions, "blockedActions" | "markable"> & {
    decisions: Decision[];
    nextActions: Action[];
    choices: EpicDecisions["available"];
    trail: PhaseTrail;
  };
export type ReleaseSummary = Release & { nextActions: Action[] };
export type ReleaseDetail = ReleaseView & {
  release: Release;
  bugs: Task[];
  pullRequests: PullRequest[];
  documents: DocumentMeta[];
  steps: DeployStep[];
  missing: Missing[];
  nextActions: Action[];
};
export type BugCandidate = Pick<Task, "key" | "epicKey" | "title" | "status" | "criticality"> & {
  situation: Situation;
  excerpt: string;
};
export type WaitingAction = Action & { since: Timestamp; pendency: Pendency | null };
export type WaitingEpic = { epic: Epic; actions: WaitingAction[] };
export type IdleEpic = {
  epic: Epic;
  actions: Action[];
  stopped: { taskKeys: string[]; ended: boolean } | null;
};
export type RequestsOfEpic = { epic: Epic; requests: EpicRequest[] };
export type ActiveSession = Session & {
  epicTitle: string | null;
  tasks: (Pick<Task, "key" | "title" | "epicKey" | "agent"> & {
    checked: number;
    criteria: number;
  })[];
  request: Pick<EpicRequest, "key" | "text"> | null;
  isWorking: boolean;
};
export type HomeReport = {
  yours: WaitingEpic[];
  waitingOthers: WaitingEpic[];
  idleEpics: IdleEpic[];
  idleRequests: RequestsOfEpic[];
  activeSessions: ActiveSession[];
};
export type HistoryPage = {
  events: Event[];
  next: number | null;
  roles: Record<string, Session["role"]>;
};
export type RepositoryInfo = { name: string; path: string; currentBranch: string | null };
export type RepositoryState = RepositoryInfo & {
  lastCommit: { hash: string; date: string; message: string } | null;
};
export type FolderReport = { path: string; isEmpty: boolean; repositories: number };
export type ToolsReport = {
  githubAccounts: string[];
  github: "pronto" | "sem_login" | "ausente" | "sem_resposta";
  claude: "pronto" | "ausente" | "sem_resposta";
  plugins: InstalledPlugin[];
};
export type OracleSummary = Pick<
  OracleConversation,
  "id" | "title" | "status" | "verdict" | "startedAt" | "updatedAt"
> & { costUsd: number };
export type OracleDetail = {
  conversation: OracleSummary & Pick<OracleConversation, "failure">;
  messages: OracleMessage[];
  progress: OracleProgress | null;
};
export type OracleLive = { conversationId: string; progress: OracleProgress | null };
