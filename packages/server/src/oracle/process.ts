import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const KILL_AFTER_MS = 3000;
const MAX_ERROR_OUTPUT = 4000;

export type OracleProcess = {
  pid: number | null;
  closed: Promise<{ missing: boolean; output: string }>;
  stop: () => void;
};

function signalGroup(pid: number, signal: NodeJS.Signals): boolean {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
}

export function openOracle(
  program: string,
  args: string[],
  {
    cwd,
    env,
    input,
    onLine,
  }: {
    cwd: string;
    env: Record<string, string>;
    input: string;
    onLine: (line: unknown) => void;
  },
): OracleProcess {
  const child = spawn(program, args, { cwd, env, detached: true, stdio: ["pipe", "pipe", "pipe"] });
  let output = "";
  let missing = false;
  let timer: NodeJS.Timeout | undefined;

  const lines = createInterface({ input: child.stdout });
  const linesEnd = new Promise<void>((resolve) => lines.once("close", resolve));
  lines.on("line", (line) => {
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      return;
    }
    onLine(value);
  });
  child.stderr.on("data", (part: Buffer) => {
    output = (output + part.toString()).slice(-MAX_ERROR_OUTPUT);
  });
  child.stdin.on("error", () => {});
  child.stdin.end(input);

  const closed = new Promise<{ missing: boolean; output: string }>((resolve) => {
    child.once("error", (error) => {
      missing = "code" in error && error.code === "ENOENT";
      output ||= error.message;
      if (child.pid === undefined) resolve({ missing, output });
    });
    child.once("exit", () => {
      if (child.pid !== undefined) signalGroup(child.pid, "SIGKILL");
    });
    child.once("close", () => {
      clearTimeout(timer);
      void linesEnd.then(() => resolve({ missing, output }));
    });
  });

  return {
    pid: child.pid ?? null,
    closed,
    stop: () => {
      const { pid } = child;
      if (pid === undefined || timer) return;
      signalGroup(pid, "SIGTERM");
      timer = setTimeout(() => signalGroup(pid, "SIGKILL"), KILL_AFTER_MS);
    },
  };
}

export function stopOrphan(pid: number, sessionId: string): void {
  let command: string;
  try {
    command = readFileSync(`/proc/${pid}/cmdline`, "utf8");
  } catch {
    return;
  }
  if (command.split("\0").includes(sessionId)) signalGroup(pid, "SIGKILL");
}
