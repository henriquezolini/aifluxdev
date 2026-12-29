import type { Event, LiveEvent, OracleLive } from "@flux/core";

export type Listener = (event: LiveEvent) => void;
export type OracleListener = (live: OracleLive) => void;

export interface Bus {
  publish: (event: Event) => void;
  subscribe: (companyId: string, listener: Listener) => () => void;
  publishOracle: (companyId: string, live: OracleLive) => void;
  subscribeOracle: (companyId: string, listener: OracleListener) => () => void;
}

function createChannel<T>() {
  const listeners = new Map<(value: T) => void, string>();
  return {
    publish: (companyId: string, value: T) => {
      for (const [listener, wanted] of [...listeners]) if (wanted === companyId) listener(value);
    },
    subscribe: (companyId: string, listener: (value: T) => void) => {
      listeners.set(listener, companyId);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function createBus(): Bus {
  const events = createChannel<LiveEvent>();
  const oracle = createChannel<OracleLive>();
  return {
    publish: ({ id, type, epicKey, taskKey, companyId }) =>
      events.publish(companyId, { id, type, epicKey, taskKey }),
    subscribe: events.subscribe,
    publishOracle: oracle.publish,
    subscribeOracle: oracle.subscribe,
  };
}
