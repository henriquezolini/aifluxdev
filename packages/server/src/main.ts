import { type Config, loadConfig } from "./config.ts";
import { writeProcessFiles } from "./process-files.ts";
import { PANEL_ID } from "./routes/system.ts";
import { startServer } from "./server.ts";

const isPortBusy = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "EADDRINUSE";

async function isPanelAlive({ host, port }: Config): Promise<boolean> {
  try {
    const response = await fetch(`http://${host}:${port}/api/saude`, {
      signal: AbortSignal.timeout(2000),
    });
    const health = (await response.json()) as { painel?: unknown };
    return response.ok && health.painel === PANEL_ID;
  } catch {
    return false;
  }
}

async function run(config: Config): Promise<void> {
  const server = await startServer(config);
  const removeFiles = writeProcessFiles(config.home, server.url);
  process.once("exit", removeFiles);
  console.log(`Painel em ${server.url}`);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void server.stop().finally(() => process.exit(0));
    });
  }
}

try {
  const config = loadConfig();
  try {
    await run(config);
  } catch (error) {
    if (!isPortBusy(error)) throw error;
    const url = `http://${config.host}:${config.port}`;
    if (!(await isPanelAlive(config))) {
      throw new Error(
        `A porta ${config.port} está em uso por outro programa. Feche-o ou escolha outra porta em FLUX_PORT.`,
      );
    }
    console.log(`O painel já está no ar em ${url}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
