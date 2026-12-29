import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const args = process.argv.slice(2);
const optionOf = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const folder = optionOf("--add-dir");
const planPath = join(process.cwd(), ".oraculo-falso.json");
const plan = existsSync(planPath) ? JSON.parse(readFileSync(planPath, "utf8")) : {};
const message = readFileSync(0, "utf8");
const sessionId = optionOf("--resume") ?? optionOf("--session-id");
const { modo = "responde", resposta = "Resposta de teste.", pausaMs = 0, custo = 0.05 } = plan;

appendFileSync(
  join(folder, "chamadas.jsonl"),
  `${JSON.stringify({ args, env: process.env, message, cwd: process.cwd(), pid: process.pid })}\n`,
);

const say = (line) =>
  process.stdout.write(`${JSON.stringify({ session_id: sessionId, ...line })}\n`);
const event = (value) => say({ type: "stream_event", event: value });
const end = (fields) =>
  say({ type: "result", subtype: "success", is_error: false, total_cost_usd: custo, ...fields });
const fail = (error, text) => {
  say({ type: "assistant", error, message: { content: [{ type: "text", text }] } });
  end({ is_error: true, result: text, total_cost_usd: 0 });
  process.exit(1);
};
const use = async (name, input) => {
  event({ type: "message_start" });
  say({ type: "assistant", message: { content: [{ type: "tool_use", name, input }] } });
  await wait(pausaMs);
};

if (modo === "sessao-perdida" && optionOf("--resume")) {
  end({
    subtype: "error_during_execution",
    is_error: true,
    errors: [`No conversation found with session ID: ${sessionId}`],
    startup_failure_reason: "resume_target_not_found",
    total_cost_usd: 0,
  });
  process.exit(1);
}
say({
  type: "system",
  subtype: "init",
  tools: modo === "excesso" ? ["Read", "Grep", "Glob", "Bash"] : ["Glob", "Grep", "Read"],
  mcp_servers: [],
  plugins: [],
  permissionMode: "dontAsk",
});
if (modo === "sem-login") fail("authentication_failed", "Not logged in · Please run /login");
if (modo === "limite") fail("rate_limit", "You've hit your session limit · resets 3:45pm");
if (modo === "quebra") {
  process.stderr.write("falha interna\n");
  process.exit(1);
}

const root = process.cwd();
const leituras = plan.leituras ?? ["api/LEIA.txt", "web/LEIA.txt"];
await use("Grep", { pattern: plan.busca ?? "pedido", path: join(root, "api") });
for (const path of leituras) await use("Read", { file_path: join(root, path) });

if (modo === "teimoso") process.on("SIGTERM", () => {});
event({ type: "message_start" });
event({ type: "content_block_start", content_block: { type: "text" } });
const partes = resposta.match(/[\s\S]{1,60}/g) ?? [];
const mostradas = ["pendura", "teimoso", "excesso"].includes(modo)
  ? partes.slice(0, plan.partes ?? partes.length)
  : partes;
for (const text of mostradas) {
  event({ type: "content_block_delta", delta: { type: "text_delta", text } });
  await wait(pausaMs / 10);
}
if (mostradas !== partes) await wait(600_000);
say({ type: "assistant", message: { content: [{ type: "text", text: resposta }] } });
end({ result: resposta });
