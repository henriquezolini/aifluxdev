import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Actor } from "@flux/core";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type MiddlewareHandler } from "hono";
import type { Env } from "./http/env.ts";
import { type AcceptsBinary, type Access, identify, localOnly } from "./http/guard.ts";
import { requestOf, writeRequestOf } from "./http/route.ts";
import type { Log } from "./logger.ts";
import { ROUTES } from "./routes/index.ts";
import type { Context } from "./services/context.ts";

const BINARY_PATHS = ROUTES.filter((route) => route.method !== "GET" && route.binary).map(
  ({ method, path }) => ({
    method,
    pattern: new RegExp(`^/api${path.replace(/:\w+/g, "[^/]+")}$`),
  }),
);
const acceptsBinary: AcceptsBinary = (method, path) =>
  BINARY_PATHS.some((route) => route.method === method && route.pattern.test(path));

export type AppOptions = Access & { webDir: string; log: Log };

function describeActor(actor: Actor | null | undefined): string {
  if (!actor) return "sem-autor";
  if (actor.kind === "voce") return "voce";
  return actor.kind === "sessao" ? `sessao:${actor.sessionId}` : `sistema:${actor.name}`;
}

const logWrites =
  (log: Log): MiddlewareHandler<Env> =>
  async (c, next) => {
    await next();
    const { method, path } = c.req;
    if (method === "GET" || method === "HEAD") return;
    log(`${method} ${path} ${c.res.status} ${describeActor(c.get("actor"))}`);
  };

const tokenScript = (token: string): string =>
  `<script>window.__FLUX__=${JSON.stringify({ token })}</script>`;

function indexPage(webDir: string, script: string): MiddlewareHandler<Env> {
  return async (c, next) => {
    let html: string;
    try {
      html = await readFile(join(webDir, "index.html"), "utf8");
    } catch {
      return next();
    }
    const page = html.includes("<head>")
      ? html.replace("<head>", () => `<head>${script}`)
      : `${script}${html}`;
    return c.html(page, 200, { "Cache-Control": "no-store" });
  };
}

export function createApp(ctx: Context, { webDir, log, ...access }: AppOptions): Hono<Env> {
  const app = new Hono<Env>();
  const script = tokenScript(access.token);
  const index = indexPage(webDir, script);

  app.use("/api/*", logWrites(log));
  app.use("*", localOnly);
  app.use("/api/*", identify(ctx, access, acceptsBinary));

  for (const route of ROUTES) {
    app.on(route.method, `/api${route.path}`, async (c) => {
      if (route.method === "GET") return route.handle(requestOf(ctx, c));
      const actor = c.get("actor") as Actor;
      return route.handle(writeRequestOf(ctx, c, actor));
    });
  }

  app.all("/api/*", (c) =>
    c.json(
      {
        code: "rota_inexistente",
        message: `A rota ${c.req.method} ${c.req.path} não existe.`,
        next: "confira o endereço e o método.",
      },
      404,
    ),
  );

  app.get("/", index);
  app.get("/index.html", index);
  app.get("*", serveStatic({ root: webDir }));
  app.get("*", index);

  app.notFound((c) => c.html(`${script}<p>A tela não foi compilada. Rode: pnpm build</p>`, 404));
  app.onError((error, c) => {
    log(`ERRO ${c.req.method} ${c.req.path} ${error.stack ?? error.message}`);
    return c.json(
      {
        code: "erro_interno",
        message: "O servidor falhou ao atender o pedido. Nada foi gravado.",
        next: `veja a causa em ${join(ctx.home, "painel.log")} e repita.`,
      },
      500,
    );
  });

  return app;
}
