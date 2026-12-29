export type ToastInput = { kind: "error" | "success"; message: string; next?: string };
export type ToastItem = ToastInput & { id: number };

let items: readonly ToastItem[] = [];
let lastId = 0;
const listeners = new Set<() => void>();

function change(next: readonly ToastItem[]): void {
  items = next;
  for (const listener of listeners) listener();
}

export function showToast(toast: ToastInput): void {
  if (items.some(({ message, kind }) => message === toast.message && kind === toast.kind)) return;
  lastId += 1;
  change([...items, { ...toast, id: lastId }]);
}

export const dismissToast = (id: number): void => change(items.filter((item) => item.id !== id));

export const toastStore = {
  read: () => items,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
