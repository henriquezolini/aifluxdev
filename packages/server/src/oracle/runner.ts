import { randomUUID } from "node:crypto";
import {
  type Company,
  finishOracle,
  ORACLE_TIME_LIMIT_MS,
  type OracleConversation,
  type OracleOutcome,
  type OraclePlace,
  type OracleProgress,
  type OracleReading,
  oracleArguments,
  oracleEnvironment,
  oracleFailure,
  readOracleLine,
  START_OF_READING,
} from "@flux/core";
import type { Bus } from "../bus.ts";
import type { Database } from "../db/database.ts";
import type { Store } from "../db/store.ts";
import type { Log } from "../logger.ts";
import { companyFolders, conversationFolder, INSTRUCTIONS_PATH } from "./files.ts";
import { type OracleProcess, openOracle, stopOrphan } from "./process.ts";

const PROGRESS_INTERVAL_MS = 150;

export type OracleSettings = { program: string; timeLimitMs: number };
export const ORACLE_SETTINGS: OracleSettings = {
  program: "claude",
  timeLimitMs: ORACLE_TIME_LIMIT_MS,
};

export type OracleRequest = {
  company: Company;
  conversation: OracleConversation;
  promptOf: (isNewSession: boolean) => string;
};

type Ending = "parada" | "interrompida" | "tempo" | "excluida" | "excesso";
type Run = {
  companyId: string;
  reading: OracleReading;
  process: OracleProcess | null;
  ending: Ending | null;
  done: Promise<void>;
  notice: NodeJS.Timeout | null;
};

export interface OracleRunner {
  start: (request: OracleRequest) => void;
  progressOf: (id: string) => OracleProgress | null;
  stop: (id: string, ending: "parada" | "excluida") => Promise<void>;
  recover: () => void;
  close: () => Promise<void>;
}

export function createOracleRunner({
  home,
  db,
  store,
  bus,
  now,
  log,
  settings,
}: {
  home: string;
  db: Database;
  store: Store;
  bus: Bus;
  now: () => string;
  log: Log;
  settings: OracleSettings;
}): OracleRunner {
  const runs = new Map<string, Run>();
  let isClosed = false;

  const change = (companyId: string, id: string, fields: Partial<OracleConversation>) => {
    const conversation = store.oracle.find(companyId, id);
    if (conversation) store.oracle.save({ ...conversation, ...fields });
  };

  const finish = (companyId: string, id: string, outcome: OracleOutcome) => {
    const conversation = store.oracle.find(companyId, id);
    if (!conversation) return;
    db.transaction(() => {
      const ended = finishOracle(conversation, outcome, now());
      store.oracle.save(ended.conversation);
      if (ended.message) store.oracle.addMessage(ended.message);
      return { ok: true, value: true };
    });
  };

  const announce = (id: string, run: Run) => {
    run.notice ??= setTimeout(() => {
      run.notice = null;
      if (runs.get(id) !== run) return;
      bus.publishOracle(run.companyId, { conversationId: id, progress: run.reading.progress });
    }, PROGRESS_INTERVAL_MS);
  };

  const launch = async (
    { company, conversation, promptOf }: OracleRequest,
    run: Run,
    resume: string | null,
  ): Promise<OracleOutcome> => {
    const folder = { home, companyId: company.id, id: conversation.id };
    const folders = companyFolders(folder);
    const places: OraclePlace[] = [
      { path: company.rootPath, name: "" },
      { path: conversationFolder(folder), name: "Conversa" },
      ...folders.slice(1).map((path) => ({ path, name: "Documento do painel" })),
    ];
    const sessionId = resume ?? randomUUID();
    run.reading = START_OF_READING;
    const args = oracleArguments({
      home,
      otherCompanies: store.companies
        .list()
        .map(({ id }) => id)
        .filter((id) => id !== company.id),
      instructionsPath: INSTRUCTIONS_PATH,
      folders,
      session: { id: sessionId, resume: resume !== null },
    });
    const opened = openOracle(settings.program, args, {
      cwd: company.rootPath,
      env: oracleEnvironment(process.env),
      input: promptOf(resume === null),
      onLine: (line) => {
        const before = run.reading;
        run.reading = readOracleLine(before, line, places);
        if (run.reading.excess.length > 0 && run.ending === null) {
          run.ending = "excesso";
          opened.stop();
        }
        if (run.reading.sessionId !== before.sessionId) {
          change(company.id, conversation.id, { sessionId: run.reading.sessionId });
        }
        if (run.reading.progress !== before.progress) announce(conversation.id, run);
      },
    });
    run.process = opened;
    change(company.id, conversation.id, { pid: opened.pid });
    if (run.ending !== null) opened.stop();
    const { missing, output } = await opened.closed;
    const { reading, ending } = run;
    if (missing) return { kind: "falhou", failure: oracleFailure({ kind: "ausente" }) };
    if (reading.lostSession && resume !== null && ending === null) {
      const saved = store.oracle.find(company.id, conversation.id);
      change(company.id, conversation.id, {
        sessionId: null,
        previousCostUsd: (saved?.previousCostUsd ?? 0) + (saved?.sessionCostUsd ?? 0),
        sessionCostUsd: 0,
      });
      return launch({ company, conversation, promptOf }, run, null);
    }
    const cost = reading.result?.costUsd ?? null;
    if (cost !== null) change(company.id, conversation.id, { sessionCostUsd: cost });
    if (ending === "excesso") {
      const trouble = { kind: "excesso", excess: reading.excess } as const;
      return { kind: "falhou", failure: oracleFailure(trouble) };
    }
    if (ending === "tempo") {
      const minutes = Math.max(1, Math.round(settings.timeLimitMs / 60_000));
      return { kind: "falhou", failure: oracleFailure({ kind: "tempo", minutes }) };
    }
    if (ending === "parada" || ending === "interrompida") return { kind: ending };
    if (reading.result && !reading.result.isError && reading.result.text) {
      const { filesRead } = reading.progress;
      return { kind: "respondida", text: reading.result.text, filesRead };
    }
    return { kind: "falhou", failure: oracleFailure({ kind: "erro", reading, output }) };
  };

  const work = async (request: OracleRequest, run: Run): Promise<void> => {
    const { company, conversation } = request;
    const limit = setTimeout(() => {
      run.ending ??= "tempo";
      run.process?.stop();
    }, settings.timeLimitMs);
    let outcome: OracleOutcome;
    try {
      outcome = await launch(request, run, conversation.sessionId);
    } catch (error) {
      const output = error instanceof Error ? error.message : String(error);
      log(`ERRO oráculo ${conversation.id} ${output}`);
      const failure = oracleFailure({ kind: "erro", reading: START_OF_READING, output });
      outcome = { kind: "falhou", failure };
    }
    clearTimeout(limit);
    if (run.notice) clearTimeout(run.notice);
    runs.delete(conversation.id);
    if (run.ending === "excluida") return;
    finish(company.id, conversation.id, outcome);
    bus.publishOracle(company.id, { conversationId: conversation.id, progress: null });
  };

  return {
    start: (request) => {
      if (isClosed) {
        finish(request.company.id, request.conversation.id, { kind: "interrompida" });
        return;
      }
      const run: Run = {
        companyId: request.company.id,
        reading: START_OF_READING,
        process: null,
        ending: null,
        done: Promise.resolve(),
        notice: null,
      };
      runs.set(request.conversation.id, run);
      run.done = work(request, run);
    },
    progressOf: (id) => runs.get(id)?.reading.progress ?? null,
    stop: async (id, ending) => {
      const run = runs.get(id);
      if (!run) return;
      if (run.ending === null || ending === "excluida") run.ending = ending;
      run.process?.stop();
      await run.done;
    },
    recover: () => {
      for (const { companyId, id, pid, sessionId } of store.oracle.analysing()) {
        if (pid !== null && sessionId !== null) stopOrphan(pid, sessionId);
        finish(companyId, id, { kind: "interrompida" });
      }
    },
    close: async () => {
      isClosed = true;
      const open = [...runs.values()];
      for (const run of open) {
        run.ending ??= "interrompida";
        run.process?.stop();
      }
      await Promise.all(open.map(({ done }) => done));
    },
  };
}
