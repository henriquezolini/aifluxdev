import type { ReleaseDetail } from "@flux/core";
import { Check, Copy } from "lucide-react";
import { Link } from "react-router";
import { useDocumentContent } from "../api/queries.ts";
import { bugDocumentLink } from "../bugs/links.ts";
import { FormattedText } from "../documents/FormattedText.tsx";
import { Block } from "../epic/Block.tsx";
import { latestOfType } from "../epic/documents.ts";
import { Button } from "../ui/Button.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { useCopy } from "../ui/use-copy.ts";

export function ApprovalRequest({ detail: { release, documents } }: { detail: ReleaseDetail }) {
  const document = latestOfType(documents, "pedido-aprovacao");
  const { data: text } = useDocumentContent(document);
  const { isCopied, copy } = useCopy("abra o documento, selecione o texto e copie à mão.");
  if (!document) return null;
  return (
    <Block
      title="Pedido de aprovação"
      startsOpen={release.status === "publicado"}
      action={
        <Button
          icon={isCopied ? Check : Copy}
          disabled={text === undefined}
          onClick={() => void copy(text ?? "")}
        >
          {isCopied ? "Copiado" : "Copiar texto"}
        </Button>
      }
    >
      <div className="space-y-4 p-4">
        {text === undefined ? <Skeleton label="Lendo o pedido" /> : <FormattedText text={text} />}
        <Link
          to={bugDocumentLink(release.companyId, document.id)}
          className="font-medium text-accent hover:underline"
        >
          Abrir para ler
        </Link>
      </div>
    </Block>
  );
}
