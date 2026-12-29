import type { LiveEvent, OracleLive } from "@flux/core";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { affectedBy, keys } from "./keys.ts";
import { applyOracleLive } from "./oracle.ts";
import { refreshCards } from "./tasks.ts";

export const CHANGE_HIGHLIGHT_MS = 2000;
const BATCH_MS = 80;
const RETRY_MS = 3000;

export type LiveStatus = "conectando" | "ao_vivo" | "reconectando";
type Live = { status: LiveStatus; changed: ReadonlySet<string> };

const LiveContext = createContext<Live>({ status: "conectando", changed: new Set() });

export const useLiveState = (): Live => useContext(LiveContext);
export const useRecentlyChanged = (key: string): boolean =>
  useContext(LiveContext).changed.has(key);

export function useLive(companyId: string | null): Live {
  const client = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>("conectando");
  const [changed, setChanged] = useState<ReadonlySet<string>>(new Set());
  const dropped = useRef(false);

  useEffect(() => {
    if (companyId === null) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let pending: LiveEvent[] = [];
    const later = (delay: number, work: () => void) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        work();
      }, delay);
      timers.add(timer);
    };

    const flush = () => {
      const events = pending;
      pending = [];
      const affected = new Map(
        events
          .flatMap((event) => affectedBy(companyId, event))
          .map((filter) => [JSON.stringify(filter), filter]),
      );
      for (const filter of affected.values()) void client.invalidateQueries(filter);
      void refreshCards(client, companyId, events);
      const names = events
        .flatMap(({ epicKey, taskKey }) => [epicKey, taskKey])
        .filter((name) => name !== null);
      if (names.length === 0) return;
      setChanged((current) => new Set([...current, ...names]));
      later(CHANGE_HIGHLIGHT_MS, () =>
        setChanged((current) => new Set([...current].filter((name) => !names.includes(name)))),
      );
    };

    const connect = () => {
      const opened = new EventSource(
        `/api/eventos/stream?empresa=${encodeURIComponent(companyId)}`,
      );
      opened.onopen = () => {
        setStatus("ao_vivo");
        if (dropped.current) void client.invalidateQueries({ queryKey: keys.company(companyId) });
        dropped.current = false;
      };
      opened.onerror = () => {
        dropped.current = true;
        setStatus("reconectando");
        if (opened.readyState !== EventSource.CLOSED) return;
        later(RETRY_MS, () => {
          source = connect();
        });
      };
      opened.onmessage = ({ data }) => {
        if (pending.length === 0) later(BATCH_MS, flush);
        pending.push(JSON.parse(data) as LiveEvent);
      };
      opened.addEventListener("oraculo", ({ data }) => {
        applyOracleLive(client, companyId, JSON.parse(data) as OracleLive);
      });
      return opened;
    };
    let source = connect();
    return () => {
      source.close();
      for (const timer of timers) clearTimeout(timer);
      setStatus("conectando");
      setChanged(new Set());
    };
  }, [companyId, client]);

  return { status, changed };
}

export function LiveProvider({
  companyId,
  children,
}: {
  companyId: string | null;
  children: ReactNode;
}) {
  return <LiveContext value={useLive(companyId)}>{children}</LiveContext>;
}
