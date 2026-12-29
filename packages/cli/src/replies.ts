import type {
  Action,
  Company,
  Decision,
  DeployStep,
  DocumentMeta,
  Epic,
  EpicRequest,
  Event,
  Missing,
  Pendency,
  PullRequest,
  Release,
  Task,
} from "@flux/core";

type Changed = { changed: boolean };
export type WithActions<T> = T & { nextActions: Action[] };
export type EpicWithActions = WithActions<Epic>;
export type EpicDetail = WithActions<{
  epic: Epic;
  tasks: Task[];
  pendencies: Pendency[];
  pullRequests: PullRequest[];
}>;
export type EpicReply = Changed & WithActions<{ epic: Epic }>;
export type StepsReply = Changed & WithActions<{ steps: DeployStep[] }>;
export type TaskReply = Changed & WithActions<{ task: Task; summaries: string[] }>;
export type TasksReply = WithActions<{ tasks: Task[] }>;
export type BugReply = WithActions<{ bug: Task }>;
export type PendencyReply = WithActions<{ pendency: Pendency }>;
export type RequestReply = Changed & WithActions<{ request: EpicRequest }>;
export type DecisionReply = WithActions<{ decision: Decision }>;
export type DocumentReply = { document: DocumentMeta; version: number };
export type DraftReply = {
  path: string;
  draft: string;
  from: "rascunho" | "versao" | "modelo";
  saveCommand: string;
};
export type PullRequestReply = Changed & WithActions<{ pullRequest: PullRequest }>;
export type CommentsReply = WithActions<{ pullRequests: PullRequest[] }>;
export type SyncReply = PullRequestReply & { read: boolean };
export type ReleaseReply = Changed & WithActions<{ release: Release }>;
export type ReleaseDetail = WithActions<{
  release: Release;
  bugs: Task[];
  pullRequests: PullRequest[];
  steps: DeployStep[];
  missing: Missing[];
}>;
export type History = { events: Event[]; next: number | null };
export type WorkOrder = WithActions<{ text: string }>;
export type CompanyReply = Changed & { company: Company };
