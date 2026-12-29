import {
  type EpicDetail,
  type EpicRequest,
  isSessionActive,
  REQUEST_STATUS_LABELS,
  type Session,
} from "@flux/core";
import { useCommand } from "../api/epics.ts";
import { formatDateTime, plural } from "../lib/format.ts";
import { Button } from "../ui/Button.tsx";
import { CommandLine } from "../ui/CommandLine.tsx";
import { Key } from "../ui/Key.tsx";
import { useNow } from "../ui/RelativeTime.tsx";
import { Block } from "./Block.tsx";
import { LastSignal } from "./LastSignal.tsx";
import type { Panel } from "./panel.ts";
import { requestCommand } from "./RequestDialog.tsx";

function OpenRequest({
  request,
  sessions,
  companyId,
}: {
  request: EpicRequest;
  sessions: readonly Session[];
  companyId: string;
}) {
  const command = useCommand(companyId);
  const now = new Date(useNow()).toISOString();
  const working = sessions.find(({ id }) => id === request.sessionId);
  const isWorking = working !== undefined && isSessionActive(working, now);
  return (
    <>
      <div className="min-w-0 grow basis-60">
        <p className="line-clamp-3 whitespace-pre-line">
          <Key>{request.key}</Key> {request.text}
        </p>
        <p className="text-text-muted">
          {isWorking ? (
            <>
              O Claude está atendendo. <LastSignal at={working.lastSeenAt} />
            </>
          ) : (
            "Esperando o Claude."
          )}
        </p>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-x-2 gap-y-1">
        {!isWorking && <CommandLine command={requestCommand(request.key)} newConversation />}
        <Button
          variant="quiet"
          loading={command.isPending}
          onClick={() => command.mutate({ path: `/pedidos/${request.key}/retirar` })}
        >
          Retirar
        </Button>
      </div>
    </>
  );
}

function AnsweredRequest({
  request: { key, text, status, closedAt, answer },
  onOpen,
}: {
  request: EpicRequest;
  onOpen: (panel: Panel) => void;
}) {
  const isNew = status === "respondido";
  return (
    <>
      <div className="min-w-0 grow basis-80">
        <p className="line-clamp-3 whitespace-pre-line">
          <Key>{key}</Key> {text}
        </p>
        <p className="text-text-muted">
          {isNew
            ? "Respondido, esperando a sua leitura."
            : `${REQUEST_STATUS_LABELS[status]}${closedAt ? ` em ${formatDateTime(closedAt)}` : ""}.`}
        </p>
      </div>
      {answer !== null && (
        <Button onClick={() => onOpen({ kind: "pedido", key })}>
          {isNew ? "Ler resposta" : "Reler"}
        </Button>
      )}
    </>
  );
}

const ROW = "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3";

export function Requests({
  detail: { epic, requests, sessions },
  onOpen,
}: {
  detail: EpicDetail;
  onOpen: (panel: Panel) => void;
}) {
  if (requests.length === 0) return null;
  const current = requests.filter(({ closedAt }) => closedAt === null);
  const past = requests.filter(({ closedAt }) => closedAt !== null).reverse();
  return (
    <Block
      id="pedidos"
      title="Pedidos"
      summary={
        current.length > 0
          ? plural(current.length, "em aberto", "em aberto")
          : plural(past.length, "encerrado", "encerrados")
      }
      startsOpen={current.length > 0}
    >
      <ul className="divide-y divide-border">
        {current.map((request) => (
          <li key={request.key} data-request={request.key} className={ROW}>
            {request.status === "aberto" ? (
              <OpenRequest request={request} sessions={sessions} companyId={epic.companyId} />
            ) : (
              <AnsweredRequest request={request} onOpen={onOpen} />
            )}
          </li>
        ))}
      </ul>
      {past.length > 0 && (
        <details
          open={current.length === 0}
          className={current.length > 0 ? "border-t border-border" : undefined}
        >
          <summary className="px-4 py-3 font-medium text-text-muted -outline-offset-2">
            {plural(past.length, "encerrado", "encerrados")}
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {past.map((request) => (
              <li key={request.key} data-request={request.key} className={ROW}>
                <AnsweredRequest request={request} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </Block>
  );
}
