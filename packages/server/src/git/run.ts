import { execFile } from "node:child_process";
import { dirname } from "node:path";

export const COMMAND_TIMEOUT_MS = 5000;
const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
const MAX_RUNNING = 8;

export const GIT_COMMANDS = {
  refs: ["for-each-ref", "--format=%(HEAD)%00%(objectname)%00%(refname)"],
  commit: ["rev-parse", "--verify", "--quiet"],
  isAncestor: ["merge-base", "--is-ancestor"],
  distance: ["rev-list", "--left-right", "--count"],
  commits: [
    "log",
    "--no-show-signature",
    "--no-color",
    "--encoding=UTF-8",
    "--max-count=200",
    "--format=%H%x00%an%x00%s",
  ],
  lastCommit: [
    "log",
    "--no-show-signature",
    "--no-color",
    "--encoding=UTF-8",
    "--max-count=1",
    "--format=%h%x00%cs%x00%s",
  ],
} as const satisfies Record<string, readonly string[]>;
export const GH_COMMANDS = {
  view: ["pr", "view"],
  auth: ["auth", "status"],
  token: ["auth", "token", "--hostname", "github.com", "--user"],
  comments: ["api", "--hostname", "github.com", "graphql"],
  reply: ["api", "--hostname", "github.com", "--method", "POST"],
} as const satisfies Record<string, readonly string[]>;
export const CLAUDE_COMMANDS = {
  plugins: ["plugin", "list", "--json"],
} as const satisfies Record<string, readonly string[]>;
const GH_API_TIMEOUT_MS = 15_000;
const CLAUDE_TIMEOUT_MS = 15_000;
const PR_FIELDS =
  "state,mergedAt,title,body,statusCheckRollup,reviewDecision,mergeable,baseRefName,headRefName";

const REMARK = "databaseId:fullDatabaseId author{login __typename} body url createdAt";
const COMMENTS_QUERY = `query($url:URI!){viewer{login} resource(url:$url){... on PullRequest{author{login __typename} comments(last:100){nodes{${REMARK}}} reviews(last:100){nodes{${REMARK}}} reviewThreads(last:100){nodes{isResolved path line comments(first:100){nodes{${REMARK}}}}}}}}`;

export type GitCommand = keyof typeof GIT_COMMANDS;
export class CommandUnfinished extends Error {}

let running = 0;
const waiting: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running < MAX_RUNNING) running++;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

export type Outcome = { status: "ok"; output: string } | { status: "recusado" | "ausente" };

function execute(
  program: "git" | "gh" | "claude",
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  timeout: number,
): Promise<Outcome> {
  return inTurn(
    () =>
      new Promise((resolve, reject) => {
        execFile(
          program,
          args,
          { cwd, env, timeout, killSignal: "SIGKILL", maxBuffer: MAX_OUTPUT_BYTES },
          (error, stdout) => {
            if (!error) resolve({ status: "ok", output: stdout });
            else if (typeof error.code === "number") resolve({ status: "recusado" });
            else if (error.code === "ENOENT") resolve({ status: "ausente" });
            else reject(new CommandUnfinished(`${program} ${args[0]} não terminou`));
          },
        );
      }),
  );
}

async function run(...call: Parameters<typeof execute>): Promise<string | null> {
  const outcome = await execute(...call);
  return outcome.status === "ok" ? outcome.output : null;
}

function gitEnv(dir: string): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"));
  return {
    ...Object.fromEntries(inherited),
    LC_ALL: "C",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_LAZY_FETCH: "1",
    GIT_ALLOW_PROTOCOL: "none",
    GIT_CEILING_DIRECTORIES: dirname(dir),
  };
}

export function runGit(
  dir: string,
  command: GitCommand,
  values: string[],
  timeout = COMMAND_TIMEOUT_MS,
): Promise<string | null> {
  const args = [...GIT_COMMANDS[command], "--end-of-options", ...values];
  return run("git", args, dir, gitEnv(dir), timeout);
}

const ghEnv = (token?: string): NodeJS.ProcessEnv => ({
  ...process.env,
  ...(token === undefined ? {} : { GH_TOKEN: token }),
  GH_PROMPT_DISABLED: "1",
  GH_NO_UPDATE_NOTIFIER: "1",
});

export type GhAccess = { cwd: string; token?: string };

export async function openGhAccess(cwd: string, account: string | null): Promise<GhAccess | null> {
  if (account === null) return { cwd };
  const args = [...GH_COMMANDS.token, account];
  const token = (await run("gh", args, cwd, ghEnv(), COMMAND_TIMEOUT_MS))?.trim();
  return token ? { cwd, token } : null;
}

export function runGh(
  url: string,
  { cwd, token }: GhAccess,
  timeout = COMMAND_TIMEOUT_MS,
): Promise<string | null> {
  return run("gh", [...GH_COMMANDS.view, url, "--json", PR_FIELDS], cwd, ghEnv(token), timeout);
}

export function runGhComments(url: string, { cwd, token }: GhAccess): Promise<string | null> {
  const values = ["-f", `query=${COMMENTS_QUERY}`, "-f", `url=${url}`];
  return run("gh", [...GH_COMMANDS.comments, ...values], cwd, ghEnv(token), GH_API_TIMEOUT_MS);
}

export function runGhReply(
  { path, body }: { path: string; body: string },
  { cwd, token }: GhAccess,
): Promise<string | null> {
  const values = [path, "-f", `body=${body}`];
  return run("gh", [...GH_COMMANDS.reply, ...values], cwd, ghEnv(token), GH_API_TIMEOUT_MS);
}

export function checkGhLogin(cwd: string, timeout = COMMAND_TIMEOUT_MS): Promise<Outcome> {
  return execute("gh", [...GH_COMMANDS.auth], cwd, ghEnv(), timeout);
}

export function listClaudePlugins(cwd: string, timeout = CLAUDE_TIMEOUT_MS): Promise<Outcome> {
  return execute("claude", [...CLAUDE_COMMANDS.plugins], cwd, process.env, timeout);
}
