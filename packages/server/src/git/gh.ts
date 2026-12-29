import {
  type GitHubReading,
  gitHubCommentsSchema,
  gitHubReadingSchema,
  type PrComment,
  unansweredComments,
} from "@flux/core";
import { type GhAccess, openGhAccess, runGh, runGhComments, runGhReply } from "./run.ts";

export type PullRequestReading = { reading: GitHubReading; comments: PrComment[] | null };

export async function accessGitHub(cwd: string, account: string | null): Promise<GhAccess | null> {
  return openGhAccess(cwd, account).catch(() => null);
}

async function readComments(url: string, access: GhAccess): Promise<PrComment[] | null> {
  try {
    const output = await runGhComments(url, access);
    if (output === null) return null;
    const found = gitHubCommentsSchema.safeParse(JSON.parse(output)).data;
    return found ? unansweredComments(found) : null;
  } catch {
    return null;
  }
}

export async function readPullRequest(
  url: string,
  access: GhAccess,
  { withComments }: { withComments: boolean },
): Promise<PullRequestReading | null> {
  try {
    const output = await runGh(url, access);
    if (output === null) return null;
    const reading = gitHubReadingSchema.safeParse(JSON.parse(output)).data;
    if (!reading) return null;
    const isOpen = withComments && reading.state === "OPEN";
    return { reading, comments: isOpen ? await readComments(url, access) : null };
  } catch {
    return null;
  }
}

export async function publishReply(
  request: { path: string; body: string },
  access: GhAccess,
): Promise<boolean> {
  return (await runGhReply(request, access).catch(() => null)) !== null;
}
