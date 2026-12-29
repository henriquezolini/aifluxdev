import type { DeployStep } from "@flux/core";
import { useMutation } from "@tanstack/react-query";
import { useCommand } from "../api/epics.ts";
import { showToast } from "../ui/toast-store.ts";

export function useMarkStep({ key, companyId }: { key: string; companyId: string }) {
  const command = useCommand(companyId);
  const place = key.startsWith("L-") ? "lotes" : "epicos";
  return useMutation({
    mutationFn: ({ kind, n }: Pick<DeployStep, "kind" | "n">) =>
      command.mutateAsync({ path: `/${place}/${key}/passos/${n}/feito`, body: { kind } }),
    meta: { silent: true },
    onSuccess: (_, { kind, n }) =>
      showToast({
        kind: "success",
        message: kind === "preparo" ? `Preparo ${n} marcado` : `Passo ${n} marcado como feito`,
      }),
  });
}
