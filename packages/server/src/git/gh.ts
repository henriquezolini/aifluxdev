import { type GitHubReading, gitHubReadingSchema } from "@flux/core";
import { runGh } from "./run.ts";

export async function readPullRequest(url: string, cwd: string): Promise<GitHubReading | null> {
  try {
    const output = await runGh(url, cwd);
    if (output === null) return null;
    return gitHubReadingSchema.safeParse(JSON.parse(output)).data ?? null;
  } catch {
    return null;
  }
}
