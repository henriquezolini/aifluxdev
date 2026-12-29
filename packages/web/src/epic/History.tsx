import {
  type Epic,
  EVENT_GROUP_NAMES,
  EVENT_GROUPS,
  type Event,
  SESSION_ROLE_NAMES,
  type Session,
} from "@flux/core";
import { useEffect, useRef, useState } from "react";
import { useHistory } from "../api/epics.ts";
import { formatDateTime } from "../lib/format.ts";
import { CARD } from "../shell/Page.tsx";
import { Field, Select } from "../ui/Field.tsx";
import { Key } from "../ui/Key.tsx";
import { Skeleton } from "../ui/Placeholder.tsx";
import { taskLink } from "./Progress.tsx";

export function Author({
  actor,
  role,
}: {
  actor: Event["actor"];
  role?: Session["role"] | undefined;
}) {
  if (actor.kind === "voce") return <span className="font-semibold">Você</span>;
  if (actor.kind !== "sessao") return <span className="text-text-muted">Painel</span>;
  return (
    <span title={actor.sessionId}>
      Claude{role && `, ${SESSION_ROLE_NAMES[role]}`}{" "}
      <span className="font-mono text-xs text-text-muted">{actor.sessionId.slice(0, 8)}</span>
    </span>
  );
}

export function History({ epic }: { epic: Epic }) {
  const [author, setAuthor] = useState("");
  const [group, setGroup] = useState("");
  const { data, isPending, hasNextPage, isFetchingNextPage, fetchNextPage } = useHistory(
    epic.companyId,
    epic.key,
    author,
    group,
  );
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const { current } = end;
    if (!current || !hasNextPage || isFetchingNextPage) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry?.isIntersecting && void fetchNextPage(),
      { rootMargin: "200px" },
    );
    observer.observe(current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const events = data?.pages.flatMap((page) => page.events) ?? [];
  const roles = Object.assign({}, ...(data?.pages.map((page) => page.roles) ?? []));
  return (
    <div className="space-y-4 pt-6">
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <Field label="Quem fez">
          <Select value={author} onChange={({ target }) => setAuthor(target.value)}>
            <option value="">Todos</option>
            <option value="voce">Você</option>
            <option value="claude">Claude</option>
          </Select>
        </Field>
        <Field label="O que mudou">
          <Select value={group} onChange={({ target }) => setGroup(target.value)}>
            <option value="">Tudo</option>
            {EVENT_GROUP_NAMES.map((name) => (
              <option key={name} value={name}>
                {EVENT_GROUPS[name].label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {isPending ? (
        <Skeleton lines={6} />
      ) : events.length === 0 ? (
        <p className="py-6 text-text-muted">Nada com esses filtros.</p>
      ) : (
        <ol aria-label="Eventos" className={`${CARD} divide-y divide-border`}>
          {events.map(({ id, at, actor, summary, taskKey }) => (
            <li
              key={id}
              className="grid gap-x-4 px-4 py-2.5 md:grid-cols-[8.5rem_14rem_minmax(0,1fr)_3.5rem]"
            >
              <time dateTime={at} className="text-text-muted tabular-nums">
                {formatDateTime(at)}
              </time>
              <Author
                actor={actor}
                role={actor.kind === "sessao" ? roles[actor.sessionId] : undefined}
              />
              <span className="min-w-0 wrap-break-word">{summary}</span>
              {taskKey && <Key to={taskLink(taskKey)}>{taskKey}</Key>}
            </li>
          ))}
        </ol>
      )}
      <div ref={end}>{isFetchingNextPage && <Skeleton label="Carregando mais" lines={2} />}</div>
    </div>
  );
}
