import { Eye } from "lucide-react";

export function ReadOnlyNote() {
  return (
    <span
      className="inline-flex items-center gap-1.5"
      title="Ele abre o Claude Code só com leitura e busca. Não altera arquivo, não roda comando e não acessa a internet. Arquivos de senha e chave ficam bloqueados."
    >
      <Eye aria-hidden className="size-4 shrink-0" />
      Só lê os projetos. Não altera nada.
    </span>
  );
}
