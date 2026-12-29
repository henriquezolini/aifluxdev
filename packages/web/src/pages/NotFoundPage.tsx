import type { ReactNode } from "react";
import { Page } from "../shell/Page.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { EmptyState } from "../ui/Placeholder.tsx";

export function NotFoundPage({
  title = "Página não encontrada",
  children = "O endereço não leva a nenhuma página do painel.",
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <Page title={title}>
      <EmptyState
        title="Nada neste endereço"
        action={
          <ButtonLink to="/" variant="primary">
            Ir para o início
          </ButtonLink>
        }
      >
        <p>{children}</p>
      </EmptyState>
    </Page>
  );
}
