import { CircleAlert } from "lucide-react";
import type { ApiError } from "../api/client.ts";

export function FormError({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft p-3 text-danger">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 wrap-break-word">
        <p className="font-semibold">{error.message}</p>
        <p>Próximo: {error.next}</p>
      </div>
    </div>
  );
}
