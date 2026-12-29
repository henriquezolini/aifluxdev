import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";

const telas = fileURLToPath(new URL("../../../docs/telas/", import.meta.url));

export async function capturar(page: Page, etapa: string, nome: string): Promise<void> {
  if (process.env.FLUX_CAPTURAS !== "1") return;
  const largura = page.viewportSize()?.width;
  if (!largura) throw new Error("A página precisa de um viewport definido para a captura.");
  const path = `${telas}${etapa}/${nome}-${largura}.png`;
  await page.screenshot({ path, animations: "disabled" });
}
