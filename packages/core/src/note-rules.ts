import { newEvent } from "./changes.ts";
import type { Actor } from "./model/actor.ts";
import type { NewEvent } from "./model/event.ts";
import type { Timestamp } from "./model/shared.ts";
import { requireOperator } from "./operations.ts";
import { ok, type Result, refuse } from "./result.ts";

export function addNote(
  place: { epicKey: string; taskKey: string | null },
  command: { text: string },
  actor: Actor,
  now: Timestamp,
): Result<{ note: string; events: NewEvent[] }> {
  const ref = place.taskKey ?? place.epicKey;
  const allowed = requireOperator("addNote", actor, ref);
  if (!allowed.ok) return allowed;
  const note = command.text.trim();
  if (!note) {
    return refuse(
      "texto_obrigatorio",
      "A nota precisa de um texto.",
      `diga o que anotar: flux nota ${ref} "texto"`,
    );
  }
  return ok({
    note,
    events: [
      newEvent(
        { type: "nota", summary: `Nota: ${note}`, ...place, after: { text: note } },
        actor,
        now,
      ),
    ],
  });
}
