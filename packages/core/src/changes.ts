import type { Actor } from "./model/actor.ts";
import type { NewEvent } from "./model/event.ts";
import type { Timestamp } from "./model/shared.ts";

type Fields = Record<string, unknown>;

export function changedFields<T extends object>(current: T, patch: Partial<T>): Partial<T> {
  const saved = current as Fields;
  return Object.fromEntries(
    Object.entries(patch).filter(
      ([field, value]) =>
        value !== undefined && JSON.stringify(value) !== JSON.stringify(saved[field]),
    ),
  ) as Partial<T>;
}

export function previousFields(current: object, patch: object): Fields {
  const saved = current as Fields;
  return Object.fromEntries(Object.keys(patch).map((field) => [field, saved[field]]));
}

export type EventInput = Pick<NewEvent, "type" | "summary"> &
  Partial<Pick<NewEvent, "epicKey" | "taskKey" | "before" | "after">>;

export function newEvent(input: EventInput, actor: Actor, now: Timestamp): NewEvent {
  return { at: now, actor, epicKey: null, taskKey: null, before: null, after: null, ...input };
}
