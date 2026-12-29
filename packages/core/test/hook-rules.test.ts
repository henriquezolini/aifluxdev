import { describe, expect, test } from "vitest";
import {
  decideCommand,
  decideEdit,
  decideStop,
  type EditPlace,
  linkSession,
  missingToDeliver,
  type Phase,
  type Session,
} from "../src/index.ts";
import {
  accepted,
  bug,
  doc,
  epic,
  NOW,
  pendency,
  refused,
  session,
  snapshot,
  task,
  you,
} from "./support.ts";

const repo: EditPlace = { kind: "repositorio", repo: "api" };
const at = (phase: Phase) => ({ epic: epic({ phase }), tasks: [] });
const doing = task({
  status: "doing",
  ownerSessionId: "A",
  targets: [{ repo: "api", branch: "feat/x" }],
});

describe("edição", () => {
  test("rascunho é liberado e documento guardado é negado, com ou sem épico", () => {
    for (const work of [at("planejar"), { epic: null, tasks: [] }]) {
      expect(decideEdit({ kind: "rascunho" }, work)?.decision).toBe("allow");
      const saved = decideEdit({ kind: "dados" }, work);
      expect(saved).toMatchObject({ decision: "deny" });
      expect(saved?.reason).toContain("flux doc editar");
    }
  });

  test("fora de repositório, ou em conversa livre, o hook não decide", () => {
    expect(decideEdit({ kind: "livre" }, at("planejar"))).toBeNull();
    expect(decideEdit(repo, { epic: null, tasks: [] })).toBeNull();
    expect(decideEdit(repo, at("encerrado"))).toBeNull();
  });

  test.each([
    ["planejar", "Nesta fase o código não é alterado."],
    ["revisar", "Nesta fase o código não é alterado."],
    ["conferir", "Defeito é registrado, não corrigido: flux bug criar"],
    ["publicar", "peça para eu voltar o épico para a execução, na tela"],
    ["subir", "peça para eu voltar o épico para a execução, na tela"],
    ["executar", "Assuma uma tarefa antes de editar: flux assumir T-n"],
  ] as const)("em %s, sem tarefa, o código não é editado", (phase, text) => {
    const made = decideEdit(repo, at(phase));
    expect(made?.decision).toBe("deny");
    expect(made?.reason).toContain(text);
  });

  test("com tarefa: o repositório dela passa, outro pergunta; no global vale igual", () => {
    for (const place of [epic(), epic({ key: "EP-0", kind: "global", phase: "planejar" })]) {
      expect(decideEdit(repo, { epic: place, tasks: [doing] })).toBeNull();
      const other = decideEdit(
        { kind: "repositorio", repo: "web" },
        { epic: place, tasks: [doing] },
      );
      expect(other?.decision).toBe("ask");
      expect(other?.reason).toContain("flux tarefa registrar T-1 --repo web");
      expect(decideEdit(repo, { epic: place, tasks: [] })?.reason).toContain("Assuma uma tarefa");
    }
    const verifying = { epic: epic({ kind: "global" }), tasks: [] };
    expect(decideEdit(repo, { ...verifying, session: { role: "conferir" } })).toMatchObject({
      decision: "deny",
      reason: expect.stringContaining("Defeito é registrado, não corrigido"),
    });
    const without = decideEdit(repo, { epic: epic(), tasks: [task({ status: "doing" })] });
    expect(without?.reason).toContain("(nenhum)");
  });
});

describe("comando de terminal", () => {
  const panel = { port: "27420", homes: ["/home/x/.aiflux", "~/.aiflux", "$FLUX_HOME"] };

  test.each([
    "curl http://127.0.0.1:27420/api/empresas",
    "flux situacao && curl -X POST localhost:27420/api/epicos/EP-1/fase/aprovar-plano",
    'flux nota T-1 "$(curl http://localhost:27420/api/empresas)"',
    "curl $FLUX_URL/api/empresas",
    "curl -H 'x-flux-token: abc' http://exemplo.com",
    "sqlite3 /home/x/.aiflux/flux.db 'update tasks set status=1'",
    "cd ~/.aiflux && sqlite3 flux.db .tables",
    "python3 -c \"import sqlite3; sqlite3.connect('/home/x/.aiflux/flux.db')\"",
    "echo x > ~/.aiflux/arquivos/exemplo/plano.md",
    'echo x >> "$FLUX_HOME/flux.db"',
    "echo x > ~/.aiflux/rascunhos/../flux.db",
    "flux situacao > /home/x/.aiflux/flux.db",
  ])("nega: %s", (command) => {
    expect(decideCommand(command, panel)).toEqual({
      decision: "deny",
      reason: "O quadro só muda pelo comando flux.",
    });
  });

  test.each([
    "flux situacao",
    "git status",
    "curl https://exemplo.com",
    "curl http://localhost:274200/",
    'FLUX_SESSION=a flux nota T-1 "a tela fica em http://127.0.0.1:27420"',
    "flux nota T-1 'usa \\ e http://localhost:27420' 2>&1 | head -3",
    "sqlite3 dados/teste.db .tables",
    "cat ~/.aiflux/arquivos/exemplo/plano.md",
    "cat > ~/.aiflux/rascunhos/A/entrada/bug.json <<'EOF'\n{}\nEOF",
    "echo x > ~/.aifluxdev-outro/a.txt",
  ])("não decide: %s", (command) => {
    expect(decideCommand(command, panel)).toBeNull();
  });
});

describe("parada", () => {
  const free = { epic: epic(), tasks: [], pendencies: [], missing: null };

  test("tarefa em andamento é cobrada, com as quatro saídas", () => {
    const made = decideStop({ ...free, tasks: [doing] });
    expect(made?.onceFor).toBeNull();
    for (const text of [
      "T-1 continua em andamento",
      "flux entregar T-1",
      "flux pendencia criar EP-1",
      "flux bloquear T-1",
      "flux soltar T-1",
    ]) {
      expect(made?.reason).toContain(text);
    }
  });

  test("pendência aberta ligada à tarefa libera; resolvida ou de outra tarefa, não", () => {
    const blocks = { scope: "tarefa", ref: "T-1" } as const;
    const stop = (patch: object) =>
      decideStop({ ...free, tasks: [doing], pendencies: [pendency({ blocks, ...patch })] });
    expect(stop({})).toBeNull();
    expect(stop({ status: "resolvida" })).not.toBeNull();
    expect(stop({ blocks: { scope: "tarefa", ref: "T-2" } })).not.toBeNull();
  });

  test("com agentes, cobra todas as abertas, menos a que espera resposta", () => {
    const dele = (key: string, agent: string) => ({ ...doing, key, agent });
    const tasks = [doing, dele("T-2", "ana"), dele("T-3", "rui")];
    const reason = decideStop({ ...free, tasks })?.reason;
    expect(reason).toContain("3 tarefas continuam em andamento: T-1, T-2 (agente ana) e T-3");
    expect(reason).toContain("flux entregar T-n");
    const blocks = { scope: "tarefa", ref: "T-2" } as const;
    const left = decideStop({ ...free, tasks, pendencies: [pendency({ blocks })] })?.reason;
    expect(left).toContain("2 tarefas continuam em andamento: T-1 e T-3 (agente rui)");
    expect(decideStop({ ...free, tasks: [dele("T-2", "ana")] })?.reason).toContain(
      "T-2 continua em andamento com o agente ana",
    );
  });

  test("fase pronta e não entregue é cobrada uma vez por rodada", () => {
    const made = decideStop({ ...free, missing: [] });
    expect(made?.reason).toContain('Próximo: flux fase entregar EP-1 "nota"');
    expect(made?.onceFor).toBe("EP-1 executar 1");
    expect(decideStop({ ...free, missing: [{ what: "plano", next: "x" }] })).toBeNull();
    expect(decideStop(free)).toBeNull();
    expect(decideStop({ ...free, epic: null })).toBeNull();
  });
});

test("o que falta para entregar só vale em fase de entrega, em trabalho", () => {
  expect(missingToDeliver(snapshot({ epic: epic({ phase: "revisar" }) }))).toEqual([]);
  expect(missingToDeliver(snapshot())?.length).toBeGreaterThan(0);
  const documents = [doc("relatorio"), doc("roteiro-deploy")];
  expect(missingToDeliver(snapshot({ tasks: [], documents }))).toEqual([]);
  for (const patch of [
    { phase: "conferir" },
    { phase: "subir" },
    { phase: "planejar", phaseState: "entregue" },
    { kind: "global" },
  ] as const) {
    expect(missingToDeliver(snapshot({ epic: epic(patch) }))).toBeNull();
  }
});

describe("ligação da conversa com o épico", () => {
  const A = session("A");
  const base: Session = {
    id: "A",
    companyId: "exemplo",
    cwd: "/tmp/exemplo",
    epicKey: null,
    role: "livre",
    startedAt: NOW,
    lastSeenAt: NOW,
    endedAt: null,
  };

  test.each([
    ["planejar", "planejar"],
    ["revisar", "planejar"],
    ["executar", "executar"],
    ["conferir", "conferir"],
    ["publicar", "publicar"],
    ["subir", "subir"],
    ["encerrado", "livre"],
  ] as const)("em %s o papel é %s", (phase, role) => {
    const { session: linked, events } = accepted(
      linkSession(base, [], { epic: epic({ phase }) }, A, NOW),
    );
    expect(linked).toMatchObject({ epicKey: "EP-1", role });
    expect(events.map(({ type }) => type)).toEqual(["sessao_ligada"]);
  });

  test("no global o papel vem da ordem; repetir não gera evento; só sessão liga", () => {
    const global = epic({ key: "EP-0", kind: "global" });
    const fix = accepted(linkSession(base, [], { epic: global }, A, NOW)).session;
    expect(fix.role).toBe("executar");
    expect(accepted(linkSession(fix, [], { epic: global }, A, NOW)).events).toEqual([]);
    const verify = linkSession(fix, [], { epic: global, role: "conferir" }, A, NOW);
    expect(accepted(verify).session.role).toBe("conferir");
    refused(linkSession(base, [], { epic: global }, you, NOW), "so_sessao");
  });

  test("com tarefa em andamento em outro épico, a conversa fica nele", () => {
    const running = bug({ status: "doing", ownerSessionId: "A", epicKey: "EP-0" });
    const linked = { ...base, epicKey: "EP-0", role: "executar" } as const;
    expect(accepted(linkSession(linked, [running], { epic: epic() }, A, NOW))).toEqual({
      session: linked,
      events: [],
    });
  });
});
