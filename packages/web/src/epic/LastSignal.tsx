import { silentMinutes } from "@flux/core";
import { TriangleAlert } from "lucide-react";
import { RelativeTime, useNow } from "../ui/RelativeTime.tsx";

export function LastSignal({ at }: { at: string }) {
  const silence = silentMinutes(at, useNow());
  if (silence === null) {
    return (
      <span className="text-text-muted">
        Último sinal <RelativeTime at={at} />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-medium text-warning">
      <TriangleAlert aria-hidden className="size-4" />
      Sem sinal há {silence} min
    </span>
  );
}
