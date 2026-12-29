import { describe, expect, test } from "vitest";
import {
  buildHome,
  descriptionOnGitHub,
  type EpicScene,
  gitHubReadingSchema,
  MAX_FILE_BYTES,
  type NextActionSnapshot,
  requireSize,
  type Session,
  sectionOf,
} from "../src/index.ts";
import {
  bug,
  checked,
  criterion,
  epic,
  globalEpic,
  NOW,
  pendency,
  pr,
  refused,
  request,
  snapshot,
  task,
} from "./support.ts";

const ago = (minutes: number) => new Date(Date.parse(NOW) - minutes * 60_000).toISOString();
const session = (id: string, patch: Partial<Session> = {}): Session => ({
  id,
  companyId: "exemplo",
  cwd: "/tmp/exemplo",
  epicKey: "EP-1",
  role: "executar",
  startedAt: ago(60),
  lastSeenAt: ago(1),
  endedAt: null,
  ...patch,
});
const scene = (
  patch: Partial<NextActionSnapshot>,
  sessions: Session[] = [],
  newestFirst: EpicScene["newestFirst"] = [],
): EpicScene => ({
  snapshot: { ...snapshot(), requests: [], releases: [], ...patch, sessions },
  newestFirst,
});

describe("início", () => {
  const running = task({
    status: "doing",
    ownerSessionId: "A",
    criteria: [checked(1), criterion(2)],
  });

  test("pedido aberto espera o Claude, ou aparece com a conversa que o atende", () => {
    const requests = [request({ sessionId: "A" }), request({ key: "S-2", status: "respondido" })];
    const stopped = buildHome([scene({ requests })], [], NOW);
    expect(stopped.idleRequests).toMatchObject([
      { epic: { key: "EP-1" }, requests: [{ key: "S-1" }] },
    ]);
    const live = [session("A", { role: "livre" })];
    const working = buildHome([scene({ requests }, live)], live, NOW);
    expect(working.idleRequests).toEqual([]);
    expect(working.activeSessions).toMatchObject([{ request: { key: "S-1" }, isWorking: true }]);
  });

  test("sessão com tarefa mostra a tarefa e quantos critérios marcou", () => {
    const sessions = [session("A")];
    const home = buildHome([scene({ tasks: [running] }, sessions)], sessions, NOW);
    expect(home.activeSessions).toMatchObject([
      {
        id: "A",
        epicTitle: "Épico",
        isWorking: true,
        tasks: [{ key: "T-1", agent: null, checked: 1, criteria: 2 }],
      },
    ]);
    expect(home.idleEpics).toEqual([]);
  });

  test("silêncio de 16 minutos põe o épico em parado e diz a tarefa", () => {
    const sessions = [session("A", { lastSeenAt: ago(16) })];
    const home = buildHome([scene({ tasks: [running] }, sessions)], sessions, NOW);
    expect(home.activeSessions).toEqual([]);
    expect(home.idleEpics).toMatchObject([{ stopped: { taskKeys: ["T-1"], ended: false } }]);
    const ended = buildHome([scene({ tasks: [running] })], [], NOW);
    expect(ended.idleEpics).toMatchObject([{ stopped: { taskKeys: ["T-1"], ended: true } }]);
  });

  test("com agentes, a conversa mostra todas, e a parada diz todas as que ficaram", () => {
    const tasks = [
      task({ key: "T-2", status: "doing", ownerSessionId: "A", agent: "ana" }),
      task({ key: "T-3", status: "doing", ownerSessionId: "A", agent: "rui" }),
      running,
    ];
    const sessions = [session("A")];
    const live = buildHome([scene({ tasks }, sessions)], sessions, NOW);
    expect(live.activeSessions).toMatchObject([
      { tasks: [{ key: "T-1" }, { key: "T-2", agent: "ana" }, { key: "T-3", agent: "rui" }] },
    ]);
    expect(buildHome([scene({ tasks })], [], NOW).idleEpics).toMatchObject([
      { stopped: { taskKeys: ["T-2", "T-3", "T-1"], ended: true } },
    ]);
  });

  test("a sessão que só executou não aparece trabalhando na conferência", () => {
    const sessions = [session("A")];
    const verifying = epic({ phase: "conferir" });
    const home = buildHome(
      [scene({ epic: verifying, roundExecutionSessionIds: ["A"] }, sessions)],
      sessions,
      NOW,
    );
    expect(home.activeSessions).toMatchObject([{ id: "A", isWorking: false }]);
    expect(home.idleEpics).toMatchObject([
      { stopped: null, actions: [{ code: "conferir", newConversation: true }] },
    ]);
  });

  test("suas ações levam a pendência inteira; terceiros ficam à parte; o global vem no fim", () => {
    const bugs = [
      bug({ key: "B-1", origin: "global", status: "verified" }),
      bug({ key: "B-3", origin: "global", criticality: "critica" }),
      bug({ key: "B-2", origin: "global" }),
    ];
    const pendencies = [
      pendency(),
      pendency({ key: "P-2", kind: "dependencia", whoDecides: "Parceiro" }),
    ];
    const home = buildHome(
      [
        scene({ epic: globalEpic(), tasks: bugs }),
        scene({ epic: epic({ phase: "planejar", phaseState: "entregue" }), pendencies }),
        scene({ epic: epic({ key: "EP-9", phase: "encerrado", closedAt: NOW }) }),
      ],
      [],
      NOW,
    );
    expect(home.yours.map(({ epic: { key } }) => key)).toEqual(["EP-1", "EP-0"]);
    expect(home.yours[0]?.actions[0]).toMatchObject({ pendency: { key: "P-1" }, since: NOW });
    expect(home.waitingOthers).toMatchObject([{ actions: [{ pendency: { key: "P-2" } }] }]);
  });

  test("conversa sem épico conta como trabalhando", () => {
    const sessions = [session("A", { epicKey: null, role: "livre" })];
    expect(buildHome([], sessions, NOW).activeSessions).toMatchObject([
      { epicTitle: null, isWorking: true, tasks: [] },
    ]);
  });
});

test("a descrição do GitHub só aparece quando é diferente da registrada", () => {
  const reading = (body?: string | null) =>
    gitHubReadingSchema.parse({ state: "OPEN", baseRefName: "main", body });
  const registered = pr({ description: "## O que muda\nTexto" });
  expect(descriptionOnGitHub(registered, reading())).toBeNull();
  expect(descriptionOnGitHub(registered, reading("## O que muda\r\nTexto\r\n"))).toBeNull();
  expect(descriptionOnGitHub(registered, reading("Outro"))).toBe("Outro");
});

test("arquivo grande é recusado com o nome dele", () => {
  expect(refused(requireSize(MAX_FILE_BYTES + 1, "tela.png"), "arquivo_grande").message).toBe(
    "tela.png passa do limite de 25 MB.",
  );
});

test("trecho de uma seção do documento, sem confundir com bloco de código", () => {
  const text = "## Veredito\nSobe.\n\n## Ressalvas\n- Um acento\n```\n## Nada\n```\n## Fim\nX";
  expect(sectionOf(text, "Ressalvas")).toBe("- Um acento\n```\n## Nada\n```");
  expect(sectionOf(text, "Fim")).toBe("X");
  expect(sectionOf(text, "Outra")).toBeNull();
});
