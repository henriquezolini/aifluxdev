import type { Actor } from "@flux/core";
import type { HttpBindings } from "@hono/node-server";

export type Env = { Bindings: HttpBindings; Variables: { actor: Actor | null } };
