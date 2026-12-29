import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decideStop } from "@flux/core";
import { type Environment, homeOf } from "../panel.ts";
import type { Hook } from "./index.ts";

function isFirstTime(env: Environment, sessionId: string, subject: string): boolean {
  const folder = join(homeOf(env), "cobrancas");
  const path = join(folder, sessionId);
  try {
    if (readFileSync(path, "utf8") === subject) return false;
  } catch {}
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeFileSync(path, subject, { mode: 0o600 });
  return true;
}

export const stop: Hook = async ({ api, input, env }) => {
  if (input.isRepeatedStop || input.isSubagent || input.isWaitingForSubagent) return "";
  const context = await api.context();
  const reminder = context && decideStop(context);
  if (!reminder) return "";
  const { reason, onceFor } = reminder;
  if (onceFor !== null && !isFirstTime(env, input.sessionId, onceFor)) return "";
  return JSON.stringify({ decision: "block", reason });
};
