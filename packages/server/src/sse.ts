import type { Bus } from "./bus.ts";

export const HEARTBEAT_MS = 25_000;

export function eventStream(bus: Bus, companyId: string, signal: AbortSignal): Response {
  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const unsubscribe = bus.subscribe(companyId, (event) =>
        send(`id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`),
      );
      const unsubscribeOracle = bus.subscribeOracle(companyId, (live) =>
        send(`event: oraculo\ndata: ${JSON.stringify(live)}\n\n`),
      );
      const heartbeat = setInterval(() => send(": batimento\n\n"), HEARTBEAT_MS);
      stop = () => {
        clearInterval(heartbeat);
        unsubscribe();
        unsubscribeOracle();
      };
      signal.addEventListener("abort", () => stop(), { once: true });
      send(": conectado\n\n");
    },
    cancel: () => stop(),
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    },
  });
}
