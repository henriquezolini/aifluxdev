import { Check, Copy } from "lucide-react";
import { IconButton } from "./Button.tsx";
import { useCopy } from "./use-copy.ts";

export function CopyBranch({ branch, className }: { branch: string; className?: string }) {
  const { isCopied, copy } = useCopy("selecione o nome da branch e copie à mão.");
  return (
    <IconButton
      icon={isCopied ? Check : Copy}
      label={isCopied ? "Branch copiada" : `Copiar a branch ${branch}`}
      title="Copiar a branch"
      {...(className ? { className } : {})}
      onClick={() => void copy(branch)}
    />
  );
}
