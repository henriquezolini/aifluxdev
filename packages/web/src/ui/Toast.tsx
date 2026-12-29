import { Check, TriangleAlert, X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { cx } from "../lib/class-names.ts";
import { IconButton } from "./Button.tsx";
import { dismissToast, type ToastItem, toastStore } from "./toast-store.ts";

const SUCCESS_MS = 5000;

function Toast({ id, kind, message, next }: ToastItem) {
  const isError = kind === "error";
  useEffect(() => {
    if (isError) return;
    const timer = setTimeout(() => dismissToast(id), SUCCESS_MS);
    return () => clearTimeout(timer);
  }, [id, isError]);

  const Icon = isError ? TriangleAlert : Check;
  return (
    <li className="pointer-events-auto flex items-start gap-3 rounded-lg border border-border bg-surface-raised p-4 shadow-lg">
      <Icon
        aria-hidden
        className={cx("mt-0.5 size-5 shrink-0", isError ? "text-danger" : "text-success")}
      />
      <div role={isError ? "alert" : "status"} className="min-w-0 grow">
        <p className="font-medium wrap-break-word">{message}</p>
        {next && <p className="text-text-muted wrap-break-word">Próximo: {next}</p>}
      </div>
      <IconButton
        icon={X}
        label="Fechar aviso"
        className="-my-1"
        onClick={() => dismissToast(id)}
      />
    </li>
  );
}

export function Toaster() {
  const items = useSyncExternalStore(toastStore.subscribe, toastStore.read);
  return (
    <ul
      aria-label="Avisos"
      className="pointer-events-none fixed right-4 print:hidden bottom-4 z-50 flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {items.map((item) => (
        <Toast key={item.id} {...item} />
      ))}
    </ul>
  );
}
