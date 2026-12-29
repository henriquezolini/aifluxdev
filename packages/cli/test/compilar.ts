import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export default function compilar(): void {
  const pacotes = ["core", "server", "cli"].flatMap((nome) => ["--filter", `@flux/${nome}`]);
  execFileSync("pnpm", [...pacotes, "build"], {
    cwd: fileURLToPath(new URL("../../..", import.meta.url)),
    stdio: ["ignore", "ignore", "inherit"],
  });
}
