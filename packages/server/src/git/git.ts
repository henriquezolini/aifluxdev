import { relative } from "node:path";
import {
  type BranchFacts,
  type BranchHead,
  branchNameSchema,
  type Company,
  commitHashSchema,
  type GitFacts,
  type RepositoryInfo,
  type RepositoryState,
  type Task,
  type TaskTarget,
} from "@flux/core";
import { findRepositories, lastFetchOf, type Repository } from "./repositories.ts";
import { COMMAND_TIMEOUT_MS, CommandUnfinished, type GitCommand, runGit } from "./run.ts";

export const CACHE_MS = 30_000;

export type GitQuery = Pick<GitFacts, "repo" | "branch" | "commit">;

export interface GitReader {
  readFacts: (company: Company, queries: GitQuery[]) => Promise<GitFacts[]>;
  readHeads: (company: Company, targets: TaskTarget[]) => Promise<BranchHead[]>;
  readBranches: (company: Company, targets: TaskTarget[]) => Promise<BranchFacts[]>;
  listRepositories: (company: Company) => Promise<RepositoryInfo[]>;
  describeRepositories: (company: Company) => Promise<RepositoryState[]>;
}

type Refs = { hashes: Map<string, string>; current: string | null };
type Opened = Repository & { refs: Refs };

const HEADS = "refs/heads/";

function parseRefs(output: string): Refs {
  const refs: Refs = { hashes: new Map(), current: null };
  for (const line of output.split("\n")) {
    const [mark, hash, name] = line.split("\0");
    if (!hash || !name) continue;
    refs.hashes.set(name, hash);
    if (mark === "*") refs.current = name.slice(HEADS.length);
  }
  return refs;
}

function once<T>(read: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const known = new Map<string, Promise<T>>();
  return (key) => {
    const found = known.get(key) ?? read(key);
    known.set(key, found);
    return found;
  };
}

type Git = (dir: string, command: GitCommand, values: string[]) => Promise<string | null>;

function createReading(rootPath: string, base: string, git: Git) {
  const findAll = once(findRepositories);
  const refsOf = once(async (path) => {
    const output = await git(path, "refs", [HEADS, "refs/remotes/"]);
    return output === null ? null : parseRefs(output);
  });
  const fetchedAt = once(lastFetchOf);

  const locate = async (repo: string, branch: string): Promise<Opened | null> => {
    let first: Opened | null = null;
    for (const found of await findAll(rootPath)) {
      if (found.name !== repo) continue;
      const refs = await refsOf(found.path);
      if (!refs) continue;
      const opened = { ...found, refs };
      if (refs.hashes.has(HEADS + branch)) return opened;
      first ??= opened;
    }
    return first;
  };

  const readCommits = async (path: string, range: string) =>
    ((await git(path, "commits", [range, "--"])) ?? "")
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [hash = "", author = "", message = ""] = line.split("\0");
        return { hash, author, message };
      });

  const branchFacts = once(async (key): Promise<BranchFacts> => {
    const [repo = "", branch = ""] = key.split("\0");
    const unread = {
      repo,
      branch,
      base,
      repoFound: false,
      existsLocally: false,
      pushed: false,
      ahead: null,
      behind: null,
      commits: [],
      fetchedAt: null,
    };
    const opened = await locate(repo, branch);
    if (!opened) return unread;
    const { path, refs } = opened;
    const facts = {
      ...unread,
      repoFound: true,
      existsLocally: refs.hashes.has(HEADS + branch),
      pushed: [...refs.hashes.keys()].some(
        (name) => name.replace(/^refs\/remotes\/[^/]+\//, "") === branch,
      ),
      fetchedAt: await fetchedAt(path),
    };
    const isComparable =
      facts.existsLocally &&
      refs.hashes.has(HEADS + base) &&
      [branch, base].every((name) => branchNameSchema.safeParse(name).success);
    if (!isComparable) return facts;
    const [ours, theirs] = [HEADS + branch, HEADS + base];
    const distance = await git(path, "distance", [`${theirs}...${ours}`, "--"]);
    const [behind, ahead] =
      /^(\d+)\t(\d+)/
        .exec(distance ?? "")
        ?.slice(1)
        .map(Number) ?? [];
    return {
      ...facts,
      ahead: ahead ?? null,
      behind: behind ?? null,
      commits: await readCommits(path, `${theirs}..${ours}`),
    };
  });

  const readFact = async ({ repo, branch, commit }: GitQuery): Promise<GitFacts> => {
    const opened = await locate(repo, branch);
    const branchExists = opened?.refs.hashes.has(HEADS + branch) ?? false;
    const facts = { repo, branch, commit, repoFound: opened !== null, branchExists };
    const missing = { ...facts, commitExists: false, commitOnBranch: false };
    if (!opened || commit === null || !commitHashSchema.safeParse(commit).success) return missing;
    const found = await git(opened.path, "commit", [`${commit}^{commit}`]);
    const hash = found?.trim() ?? "";
    if (!hash.startsWith(commit.toLowerCase())) return missing;
    const onBranch =
      branchExists &&
      branchNameSchema.safeParse(branch).success &&
      (await git(opened.path, "isAncestor", [hash, HEADS + branch])) !== null;
    return { ...facts, commitExists: true, commitOnBranch: onBranch };
  };

  const lastCommit = once(async (path): Promise<RepositoryState["lastCommit"]> => {
    const output = await git(path, "lastCommit", ["HEAD", "--"]).catch(() => null);
    const [hash = "", date = "", message = ""] = (output ?? "").trim().split("\0");
    return hash ? { hash, date, message } : null;
  });

  const listOwn = async () => {
    const own = (await findAll(rootPath)).filter(({ isCopy }) => !isCopy);
    return Promise.all(
      own.map(async ({ name, path }) => ({
        folder: path,
        info: {
          name,
          path: relative(rootPath, path) || ".",
          currentBranch: (await refsOf(path).catch(() => null))?.current ?? null,
        },
      })),
    );
  };

  return {
    readFact,
    branchFacts: ({ repo, branch }: TaskTarget) => branchFacts(`${repo}\0${branch}`),
    readHead: async ({ repo, branch }: TaskTarget): Promise<BranchHead> => {
      const opened = await locate(repo, branch);
      return { repo, branch, hash: opened?.refs.hashes.get(HEADS + branch) ?? null };
    },
    list: async (): Promise<RepositoryInfo[]> => (await listOwn()).map(({ info }) => info),
    describe: async (): Promise<RepositoryState[]> =>
      Promise.all(
        (await listOwn()).map(async ({ folder, info }) => ({
          ...info,
          lastCommit: await lastCommit(folder),
        })),
      ),
  };
}

type Reading = ReturnType<typeof createReading>;

async function unlessUnfinished<T>(work: Promise<T>): Promise<T[]> {
  try {
    return [await work];
  } catch (error) {
    if (error instanceof CommandUnfinished) return [];
    throw error;
  }
}

export function createGitReader({
  timeout = COMMAND_TIMEOUT_MS,
  clock = Date.now,
}: {
  timeout?: number;
  clock?: () => number;
} = {}): GitReader {
  const git: Git = (dir, command, values) => runGit(dir, command, values, timeout);
  const fresh = ({ rootPath, mainBranch }: Company) => createReading(rootPath, mainBranch, git);
  const known = new Map<string, { readAt: number; reading: Reading }>();
  const recent = (company: Company): Reading => {
    const now = clock();
    for (const [key, { readAt }] of known) if (now - readAt >= CACHE_MS) known.delete(key);
    const key = `${company.rootPath}\0${company.mainBranch}`;
    const found = known.get(key) ?? { readAt: now, reading: fresh(company) };
    known.set(key, found);
    return found.reading;
  };

  return {
    readFacts: async (company, queries) => {
      const reading = fresh(company);
      const facts = queries.map((query) => unlessUnfinished(reading.readFact(query)));
      return (await Promise.all(facts)).flat();
    },
    readHeads: (company, targets) => Promise.all(targets.map(fresh(company).readHead)),
    readBranches: async (company, targets) => {
      const reading = recent(company);
      const facts = targets.map((target) => unlessUnfinished(reading.branchFacts(target)));
      return (await Promise.all(facts)).flat();
    },
    listRepositories: (company) => recent(company).list(),
    describeRepositories: (company) => recent(company).describe(),
  };
}

export type GitExtra = { target?: TaskTarget; hash?: string; repo?: string };

export function queriesOf(task: Task, { target, hash, repo }: GitExtra = {}): GitQuery[] {
  const targets = target ? [...task.targets, target] : task.targets;
  return targets.flatMap(({ repo: name, branch }) => {
    const commits = task.commits.filter((commit) => commit.repo === name).map((c) => c.hash);
    const extra = hash !== undefined && (repo === undefined || repo === name) ? [hash] : [];
    return [null, ...commits, ...extra].map((commit) => ({ repo: name, branch, commit }));
  });
}

export function targetsOf(items: Pick<Task, "targets">[]): TaskTarget[] {
  const unique = new Map(
    items
      .flatMap(({ targets }) => targets)
      .map(({ repo, branch }) => [`${repo}:${branch}`, { repo, branch }]),
  );
  return [...unique.values()];
}
