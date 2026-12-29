import { text } from "node:stream/consumers";
import { sessionIdSchema } from "@flux/core";

export type HookInput = {
  sessionId: string;
  cwd: string;
  isSubagent: boolean;
  isRepeatedStop: boolean;
  isWaitingForSubagent: boolean;
  command: string;
  filePath: string;
};

const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

const hasSubagent = (tasks: unknown): boolean =>
  Array.isArray(tasks) && tasks.some((task) => task?.type === "subagent");

function parseHookInput(sent: string): HookInput {
  const raw = JSON.parse(sent) as Record<string, unknown>;
  const tool = (raw.tool_input ?? {}) as Record<string, unknown>;
  return {
    sessionId: sessionIdSchema.parse(raw.session_id),
    cwd: textOf(raw.cwd),
    isSubagent: Boolean(raw.agent_id),
    isRepeatedStop: raw.stop_hook_active === true,
    isWaitingForSubagent: hasSubagent(raw.background_tasks),
    command: textOf(tool.command),
    filePath: textOf(tool.file_path) || textOf(tool.notebook_path),
  };
}

export async function readHookInput(limitMs: number): Promise<HookInput> {
  const timer = setTimeout(() => {
    process.stdin.destroy(new Error("a entrada não chegou a tempo"));
  }, limitMs);
  try {
    return parseHookInput(await text(process.stdin));
  } finally {
    clearTimeout(timer);
  }
}
