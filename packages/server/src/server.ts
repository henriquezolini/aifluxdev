import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { createAdaptorServer } from "@hono/node-server";
import { createApp } from "./app.ts";
import { createBus } from "./bus.ts";
import type { Config } from "./config.ts";
import { startDailyBackup } from "./db/backup.ts";
import { type Database, openDatabase } from "./db/database.ts";
import { createStore, type Store } from "./db/store.ts";
import { createGitReader, type GitReader } from "./git/git.ts";
import { createLog } from "./logger.ts";
import { createOracleRunner, ORACLE_SETTINGS, type OracleSettings } from "./oracle/runner.ts";
import type { Context } from "./services/context.ts";
import { watchPullRequests } from "./services/pr-watch.ts";

export interface RunningServer {
  url: string;
  token: string;
  store: Store;
  stop: () => Promise<void>;
}

export interface ServerOptions {
  now?: () => Date;
  git?: GitReader;
  oracle?: Partial<OracleSettings>;
}

type Fetch = ReturnType<typeof createApp>["fetch"];

export async function startServer(
  config: Config,
  { now = () => new Date(), git = createGitReader(), oracle: chosen = {} }: ServerOptions = {},
): Promise<RunningServer> {
  const starting: Fetch = () => new Response("O painel está iniciando.", { status: 503 });
  let handler = starting;
  const server = createAdaptorServer({
    fetch: (request, env) => handler(request, env as Parameters<Fetch>[1]),
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const closeServer = () =>
    new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
      if ("closeAllConnections" in server) server.closeAllConnections();
    });

  let db: Database | undefined;
  try {
    mkdirSync(config.home, { recursive: true, mode: 0o700 });
    db = openDatabase(config.home);
    const opened = db;
    const stopBackup = startDailyBackup(opened, config.home, now);
    const store = createStore(opened);
    const token = randomBytes(32).toString("hex");
    const timestamp = () => now().toISOString();
    const bus = createBus();
    const log = createLog(config.home, timestamp);
    const runner = createOracleRunner({
      home: config.home,
      db: opened,
      store,
      bus,
      now: timestamp,
      log,
      settings: { ...ORACLE_SETTINGS, ...chosen },
    });
    runner.recover();
    const ctx: Context = {
      home: config.home,
      db: opened,
      store,
      bus,
      git,
      oracle: runner,
      syncTries: new Map(),
      now: timestamp,
    };
    const watcher = watchPullRequests(ctx, (error) =>
      log(`leitura dos PRs falhou: ${String(error)}`),
    );
    handler = createApp(ctx, {
      token,
      webDir: config.webDir,
      log,
    }).fetch;

    const { port } = server.address() as AddressInfo;
    return {
      url: `http://${config.host}:${port}`,
      token,
      store,
      stop: async () => {
        stopBackup();
        await watcher.stop();
        handler = starting;
        await runner.close();
        await closeServer();
        opened.close();
      },
    };
  } catch (error) {
    db?.close();
    await closeServer();
    throw error;
  }
}
