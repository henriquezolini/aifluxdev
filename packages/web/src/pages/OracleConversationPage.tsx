import { ORACLE_TITLE_LIMIT } from "@flux/core";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import {
  useAskOracle,
  useDeleteOracle,
  useOracleConversation,
  useRenameOracle,
  useStopOracle,
} from "../api/oracle.ts";
import { loadedRichText, richTextReady } from "../documents/LazyRichText.tsx";
import { Analysis } from "../oracle/Analysis.tsx";
import { Composer } from "../oracle/Composer.tsx";
import { formatCost } from "../oracle/elapsed.ts";
import { Answer, Ending, Question } from "../oracle/Messages.tsx";
import { ReadOnlyNote } from "../oracle/ReadOnlyNote.tsx";
import { useCurrentCompany } from "../shell/CompanyScope.tsx";
import { Page } from "../shell/Page.tsx";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { Field, Input } from "../ui/Field.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Dialog } from "../ui/Overlay.tsx";
import { EmptyState, Skeleton } from "../ui/Placeholder.tsx";
import { showToast } from "../ui/toast-store.ts";

function RenameDialog({
  title,
  onRename,
  isSaving,
  onClose,
}: {
  title: string;
  onRename: (title: string) => void;
  isSaving: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(title);
  return (
    <Dialog title="Renomear a conversa" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onRename(name);
        }}
        className="space-y-5"
      >
        <Field label="Nome">
          <Input
            value={name}
            maxLength={ORACLE_TITLE_LIMIT}
            onChange={({ target }) => setName(target.value)}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" loading={isSaving} disabled={!name.trim()}>
            Renomear
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteDialog({
  onDelete,
  isDeleting,
  onClose,
}: {
  onDelete: () => void;
  isDeleting: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog title="Excluir a conversa" onClose={onClose}>
      <p>As mensagens e os anexos saem do painel. Não dá para desfazer.</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="danger" loading={isDeleting} onClick={onDelete}>
          Excluir
        </Button>
      </div>
    </Dialog>
  );
}

export function OracleConversationPage() {
  const { conversationId = "" } = useParams();
  return <Conversation key={conversationId} conversationId={conversationId} />;
}

function Conversation({ conversationId }: { conversationId: string }) {
  const { id: companyId } = useCurrentCompany();
  const navigate = useNavigate();
  const { data, error } = useOracleConversation(companyId, conversationId);
  const ask = useAskOracle(companyId, conversationId);
  const stop = useStopOracle(companyId, conversationId);
  const rename = useRenameOracle(companyId, conversationId);
  const remove = useDeleteOracle(companyId, conversationId);
  const [text, setText] = useState("");
  const [dialog, setDialog] = useState<"renomear" | "excluir" | null>(null);

  const [canRead, setCanRead] = useState(() => loadedRichText() !== null);
  useEffect(() => {
    let isOpen = true;
    void richTextReady().then(() => isOpen && setCanRead(true));
    return () => {
      isOpen = false;
    };
  }, []);

  const lastQuestion = data?.messages.findLast(({ author }) => author === "voce");
  const isFirst = data?.messages[0]?.id === lastQuestion?.id;
  const questionId = isFirst ? undefined : lastQuestion?.id;
  const hasPlace = useRef(window.location.hash !== "");
  useEffect(() => {
    if (questionId === undefined || !canRead) return;
    if (!hasPlace.current) document.getElementById(`pergunta-${questionId}`)?.scrollIntoView();
    hasPlace.current = false;
  }, [questionId, canRead]);

  const list = `/${companyId}/oraculo`;
  const crumbs = [{ label: "Oráculo", to: list }];
  if (!data || !canRead) {
    return (
      <Page title={error ? "Conversa não encontrada" : "Conversa"} crumbs={crumbs}>
        {error ? (
          <EmptyState
            title={error.message}
            action={<ButtonLink to={list}>Ver as conversas</ButtonLink>}
          >
            <p>Próximo: {error.next}</p>
          </EmptyState>
        ) : (
          <Skeleton />
        )}
      </Page>
    );
  }

  const { conversation, messages, progress } = data;
  const { title, status, costUsd, startedAt } = conversation;
  const isAnalysing = status === "analisando";
  const close = () => setDialog(null);

  return (
    <Page
      title={title}
      crumbs={crumbs}
      live
      pinned={false}
      details={
        costUsd > 0 && (
          <p
            className="text-text-muted"
            title="Estimativa do Claude Code. Na assinatura, conta no limite de uso e não é cobrada à parte."
          >
            {formatCost(costUsd)} na conversa
          </p>
        )
      }
      actions={
        <Menu
          label="Mais ações"
          items={[
            { label: "Renomear", onSelect: () => setDialog("renomear") },
            { label: "Excluir", onSelect: () => setDialog("excluir") },
          ]}
        />
      }
    >
      <div className="space-y-8 pb-6">
        {messages.map((message) =>
          message.author === "voce" ? (
            <Question key={message.id} companyId={companyId} message={message} />
          ) : (
            <Answer key={message.id} companyId={companyId} title={title} message={message} />
          ),
        )}
        {isAnalysing ? (
          <Analysis companyId={companyId} startedAt={startedAt} progress={progress} />
        ) : (
          <Ending
            conversation={conversation}
            isSending={ask.isPending}
            onRepeat={() => ask.mutate({ text: lastQuestion?.text ?? "", files: [] })}
          />
        )}
      </div>
      <div className="sticky bottom-0 z-10 -mx-1 -mb-8 bg-surface px-1 pb-4">
        <Composer
          label="Continuar a conversa"
          placeholder={
            isAnalysing ? "Você pode ir escrevendo a próxima mensagem" : "Pergunte mais ou discorde"
          }
          text={text}
          onText={setText}
          isSending={ask.isPending}
          onSend={async (message) => {
            await ask.mutateAsync(message);
            setText("");
          }}
          onStop={isAnalysing ? () => stop.mutate(undefined) : undefined}
          isStopping={stop.isPending}
          below={<ReadOnlyNote />}
        />
      </div>
      {dialog === "renomear" && (
        <RenameDialog
          title={title}
          isSaving={rename.isPending}
          onRename={(name) => rename.mutate(name, { onSuccess: close })}
          onClose={close}
        />
      )}
      {dialog === "excluir" && (
        <DeleteDialog
          isDeleting={remove.isPending}
          onDelete={() =>
            remove.mutate(undefined, {
              onSuccess: () => {
                showToast({ kind: "success", message: "Conversa excluída" });
                navigate(list, { replace: true });
              },
            })
          }
          onClose={close}
        />
      )}
    </Page>
  );
}
