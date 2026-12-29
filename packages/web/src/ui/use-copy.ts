import { useEffect, useState } from "react";
import { showToast } from "./toast-store.ts";

const COPIED_MS = 2000;

export function useCopy(manual: string): {
  isCopied: boolean;
  copy: (text: string) => Promise<void>;
} {
  const [isCopied, setCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      showToast({ kind: "error", message: "O navegador não deixou copiar.", next: manual });
    }
  };
  return { isCopied, copy };
}
