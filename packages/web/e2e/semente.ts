import { join } from "node:path";
import type { Company, EpicDetail, Phase } from "@flux/core";
import { test as base, expect, type Page } from "@playwright/test";
import { type Api, clienteDe } from "./apoio.ts";
import { iniciarServidorCompilado, type ServidorCompilado, semear } from "./servidor.ts";

export const EMPRESA = "loja-exemplo";
export const EPICOS = {
  encerrado: "EP-1",
  subir: "EP-2",
  conferir: "EP-3",
  executar: "EP-4",
  planejar: "EP-5",
} as const;
export const EVIDENCIA =
  "pnpm test: 118 arquivos, 956 testes, 0 falhas; GET /v1/pedidos devolveu 200 com 3 itens";

export type Painel = ServidorCompilado & {
  voce: Api;
  pasta: string;
  arquivoDoGh: string;
  sessao: (id: string, epicKey: string, role: string) => Promise<Api>;
  epico: (key: string) => Promise<EpicDetail>;
};

export const test = base.extend<{ painel: Painel }, { modelo: string }>({
  modelo: [
    // biome-ignore lint/correctness/noEmptyPattern: o Playwright exige o padrão vazio
    async ({}, use) => {
      const { home, apagar } = await semear();
      await use(home);
      await apagar();
    },
    { scope: "worker", timeout: 90_000 },
  ],
  painel: async ({ modelo }, use, { testId }) => {
    const arquivoDoGh = join(modelo, "..", `gh-${testId}.json`);
    const servidor = await iniciarServidorCompilado({
      modelo,
      env: {
        FALSO_GH_ARQUIVO: arquivoDoGh,
        FALSO_GH_COMENTARIOS: `${arquivoDoGh}.comentarios`,
        FALSO_GH_ENVIADAS: `${arquivoDoGh}.enviadas`,
        FALSO_GH_PR: "/41",
        FALSO_GH_CONTAS: "pessoal trabalho",
      },
    });
    const voce = await clienteDe(servidor);
    const { rootPath: pasta } = await voce<Company>("GET", `/empresas/${EMPRESA}`);
    await use({
      ...servidor,
      voce,
      pasta,
      arquivoDoGh,
      sessao: async (id, epicKey, role) => {
        const api = await clienteDe(servidor, id);
        await api("POST", "/sessoes", { id, cwd: pasta, epicKey, role });
        return api;
      },
      epico: (key) => voce("GET", `/epicos/${key}`),
    });
    await servidor.parar();
  },
});

export const abrirInicio = async (page: Page, { url }: Painel) => {
  await page.goto(`${url}/${EMPRESA}`);
  await expect(page.getByText("ao vivo", { exact: true })).toBeVisible();
};

export const abrirEpico = async (page: Page, { url }: Painel, key: string, busca = "") => {
  await page.goto(`${url}/${EMPRESA}/epicos/${key}${busca}`);
  await expect(page.getByText("ao vivo", { exact: true })).toBeVisible();
};

export const faixa = (page: Page) => page.getByRole("region", { name: "Próxima ação" });
export const bloco = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
export const fase = (page: Page, phase: Phase) =>
  page.getByRole("list", { name: "Fases" }).locator(`[data-phase="${phase}"]`);

export async function conferirFase(page: Page, phase: Phase, texto: string): Promise<void> {
  await expect(fase(page, phase)).toHaveAttribute("data-state", "atual");
  await expect(fase(page, phase)).toContainText(texto);
}

export const responderTudo = async ({ voce, epico }: Painel, key: string) => {
  const { pendencies } = await epico(key);
  for (const { key: pendencia, resolvedAt } of pendencies) {
    if (resolvedAt === null) {
      await voce("POST", `/pendencias/${pendencia}/resolver`, { answer: "Sim" });
    }
  }
};

export async function levarParaRevisado(painel: Painel): Promise<void> {
  const rota = `/epicos/${EPICOS.planejar}/fase`;
  await painel.voce("POST", `${rota}/pedir-revisao`);
  const revisor = await painel.sessao("revisor-e2e", EPICOS.planejar, "planejar");
  await revisor("POST", `${rota}/entregar`, { note: "Revisado" });
}

export { expect };
