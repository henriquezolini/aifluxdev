import { type OracleProgress, readOracleVerdict } from "@flux/core";
import { useEffect, useState } from "react";
import { plural } from "../lib/format.ts";
import { AnswerText } from "./AnswerText.tsx";
import { formatElapsed } from "./elapsed.ts";
import { VerdictMark } from "./Verdict.tsx";

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="tabular-nums">{formatElapsed(Math.max(0, now - Date.parse(since)))}</span>
  );
}

export function Analysis({
  companyId,
  startedAt,
  progress,
}: {
  companyId: string;
  startedAt: string;
  progress: OracleProgress | null;
}) {
  const {
    text = "",
    activity = "Abrindo o Claude Code",
    trail = [],
    filesRead = 0,
  } = progress ?? {};
  const { verdict, body } = readOracleVerdict(text);
  const earlier = trail.at(-1) === activity ? trail.slice(0, -1) : trail;
  return (
    <section aria-label="Análise em andamento" className="space-y-6">
      <div className="rounded-lg border border-accent/30 bg-accent-soft px-4 py-3">
        <div className="flex items-baseline gap-3">
          <span
            aria-hidden
            className="size-2 shrink-0 self-center rounded-full bg-accent motion-safe:animate-pulse"
          />
          <p className="min-w-0 grow truncate font-medium text-accent-strong" title={activity}>
            {activity}
          </p>
          <p className="shrink-0 text-text-muted">
            {filesRead > 0 && `${plural(filesRead, "arquivo lido", "arquivos lidos")} em `}
            <Elapsed since={startedAt} />
          </p>
        </div>
        {earlier.length > 0 && (
          <ul aria-label="Passos anteriores" className="mt-2 space-y-0.5 pl-5 text-text-muted">
            {earlier.map((step, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: o mesmo passo pode se repetir
              <li key={index} className="truncate" title={step}>
                {step}
              </li>
            ))}
          </ul>
        )}
      </div>
      {verdict && <VerdictMark verdict={verdict} isLarge />}
      {body && <AnswerText companyId={companyId} name="ao-vivo" text={body} />}
    </section>
  );
}
