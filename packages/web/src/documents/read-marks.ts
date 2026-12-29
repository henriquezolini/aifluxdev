import type { DocumentMeta } from "@flux/core";
import { useSyncExternalStore } from "react";
import { preference } from "../lib/preferences.ts";

type Marks = Readonly<Record<string, number>>;

const stored = preference("flux.documentos-lidos");
const listeners = new Set<() => void>();

function parsed(): Marks {
  try {
    const value: unknown = JSON.parse(stored.read() ?? "{}");
    return typeof value === "object" && value !== null ? (value as Marks) : {};
  } catch {
    return {};
  }
}

let marks = parsed();

function refresh(): void {
  marks = parsed();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", refresh);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", refresh);
  };
}

export function markRead(id: string, version: number): void {
  if ((marks[id] ?? 0) >= version) return;
  stored.write(JSON.stringify({ ...parsed(), [id]: version }));
  refresh();
}

export const useReadMarks = (): Marks => useSyncExternalStore(subscribe, () => marks);

export function isUnread({ id, versions }: DocumentMeta, read: Marks): boolean {
  const last = versions.at(-1);
  return last !== undefined && last.actor.kind !== "voce" && last.n > (read[id] ?? 0);
}
