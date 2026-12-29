import { appendFileSync } from "node:fs";
import { join } from "node:path";
import type { Command } from "../args.ts";
import { type Environment, homeOf } from "../panel.ts";
import { oneLine } from "../render/output.ts";
import { HookApi } from "./api.ts";
import { type HookInput, readHookInput } from "./input.ts";
import { preBash, preEdit } from "./pre-tool.ts";
import { sessionStart } from "./session-start.ts";
import { stop } from "./stop.ts";

export type HookScene = { api: HookApi; input: HookInput; env: Environment };
export type Hook = (scene: HookScene) => Promise<string>;

const sessionEnd: Hook = async ({ api, input }) => {
  await api.post(`/sessoes/${input.sessionId}/fim`);
  return "";
};

const HOOKS: Readonly<Record<string, { limitMs: number; run: Hook }>> = {
  "session-start": { limitMs: 2000, run: sessionStart },
  stop: { limitMs: 2000, run: stop },
  "pre-edit": { limitMs: 2000, run: preEdit },
  "pre-bash": { limitMs: 2000, run: preBash },
  "session-end": { limitMs: 1000, run: sessionEnd },
};

function logFailure(env: Environment, event: string, error: unknown): void {
  const line = `${new Date().toISOString()} hook ${event}: ${oneLine(String(error), 500)}\n`;
  try {
    appendFileSync(join(homeOf(env), "painel.log"), line, { mode: 0o600 });
  } catch {}
}

async function runHook(event: string, env: Environment): Promise<string> {
  try {
    const hook = Object.hasOwn(HOOKS, event) ? HOOKS[event] : undefined;
    if (!hook) throw new Error(`evento desconhecido; conhecidos: ${Object.keys(HOOKS).join(", ")}`);
    const { limitMs, run } = hook;
    const input = await readHookInput(limitMs);
    return await run({ api: new HookApi(env, input.sessionId, limitMs), input, env });
  } catch (error) {
    logFailure(env, event, error);
    return "";
  }
}

export const hookCommand: Command = {
  name: "hook",
  args: [{ name: "evento", label: "o evento", rest: true }],
  run: async (flux, input) => ({ raw: await runHook(input.rest.join(" "), flux.env) }),
};
