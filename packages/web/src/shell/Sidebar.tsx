import { type EpicSummary, turnOf } from "@flux/core";
import {
  Bug,
  CircleHelp,
  FileText,
  House,
  type LucideIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  WandSparkles,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import { useLiveState, useRecentlyChanged } from "../api/live.tsx";
import { useCompanies, useEpics } from "../api/queries.ts";
import { cx } from "../lib/class-names.ts";
import { plural } from "../lib/format.ts";
import { TurnMark } from "../ui/Badge.tsx";
import { ButtonLink, IconButton, IconLink } from "../ui/Button.tsx";
import { Select } from "../ui/Field.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";

const ITEM =
  "flex min-h-9 items-center gap-3 rounded-md px-2 py-1.5 font-medium text-text-muted -outline-offset-2 hover:bg-surface hover:text-text aria-[current=page]:bg-surface-sunken aria-[current=page]:text-accent";

function Item({
  to,
  icon: Icon,
  label,
  end = false,
  isCollapsed,
  children,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  end?: boolean;
  isCollapsed: boolean;
  children?: ReactNode;
}) {
  const link = (
    <NavLink to={to} end={end} className={cx(ITEM, "min-w-0 grow")}>
      <Icon aria-hidden className="size-5 shrink-0" />
      <span className={isCollapsed ? "sr-only" : "min-w-0 grow truncate"}>{label}</span>
      {!isCollapsed && children}
    </NavLink>
  );
  return (
    <li className="flex">
      {isCollapsed ? (
        <Tooltip text={label} side="right">
          {link}
        </Tooltip>
      ) : (
        link
      )}
    </li>
  );
}

function EpicItem({ companyId, epic }: { companyId: string; epic: EpicSummary }) {
  const turn = turnOf(epic.nextActions);
  const isChanged = useRecentlyChanged(epic.key);
  return (
    <li>
      <NavLink
        to={`/${companyId}/epicos/${epic.key}`}
        title={epic.title}
        className={cx(
          ITEM,
          isChanged && "motion-safe:animate-changed motion-reduce:bg-accent-soft",
        )}
        data-changed={isChanged || undefined}
      >
        {turn && <TurnMark turn={turn} />}
        <span className="shrink-0 font-mono text-xs">{epic.key}</span>
        <span className="truncate">{epic.title}</span>
      </NavLink>
    </li>
  );
}

function CompanyPicker({ companyId }: { companyId: string | null }) {
  const { data: companies = [] } = useCompanies();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isListed = companies.some(({ id }) => id === companyId);
  const area = pathname.split("/")[2];
  const keepsArea = ["bugs", "oraculo", "documentos", "configuracao"].includes(area ?? "");

  if (companies.length === 0) {
    const isRegistering = pathname === "/" || pathname === "/empresas/nova";
    return isRegistering ? (
      <p className="grow px-2 text-text-muted">Nenhuma empresa ainda</p>
    ) : (
      <ButtonLink to="/empresas/nova" icon={Plus} className="grow">
        Cadastrar empresa
      </ButtonLink>
    );
  }
  return (
    <>
      <Select
        aria-label="Empresa"
        className="min-w-0 font-medium"
        value={isListed ? (companyId ?? "") : ""}
        onChange={({ target }) =>
          navigate(`/${target.value}${keepsArea && isListed ? `/${area}` : ""}`)
        }
      >
        {!isListed && <option value="">Escolha a empresa</option>}
        {companies.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
      <IconLink to="/empresas/nova" icon={Plus} label="Cadastrar empresa" />
    </>
  );
}

function Announcer() {
  const { changed } = useLiveState();
  return (
    <p aria-live="polite" className="sr-only">
      {changed.size > 0 ? `Mudou agora: ${[...changed].join(", ")}` : ""}
    </p>
  );
}

export function Sidebar({
  companyId,
  isCollapsed = false,
  onToggle,
}: {
  companyId: string | null;
  isCollapsed?: boolean;
  onToggle?: () => void;
}) {
  const { data: epics = [] } = useEpics(companyId);
  const open = epics.filter(({ kind, closedAt }) => kind === "normal" && closedAt === null);
  const openBugs = epics.find(({ kind }) => kind === "global")?.openBugs ?? 0;
  const base = `/${companyId}`;

  return (
    <div className={cx("flex h-full flex-col gap-4", onToggle && "p-3")}>
      <div className={cx("flex items-center", isCollapsed ? "justify-center" : "min-h-9 pl-2")}>
        {!isCollapsed && (
          <Link to="/" className="grow text-base font-semibold tracking-tight">
            aifluxdev
          </Link>
        )}
        {onToggle && (
          <IconButton
            icon={isCollapsed ? PanelLeftOpen : PanelLeftClose}
            label={isCollapsed ? "Abrir a barra lateral" : "Recolher a barra lateral"}
            aria-expanded={!isCollapsed}
            onClick={onToggle}
          />
        )}
      </div>
      {!isCollapsed && (
        <div className="flex items-center gap-1">
          <CompanyPicker companyId={companyId} />
        </div>
      )}
      <nav aria-label="Principal" className="flex min-h-0 grow flex-col">
        {companyId !== null && (
          <ul className="min-h-0 space-y-1 overflow-y-auto">
            <Item to={base} end icon={House} label="Início" isCollapsed={isCollapsed} />
            <Item
              to={`${base}/oraculo`}
              icon={WandSparkles}
              label="Oráculo"
              isCollapsed={isCollapsed}
            />
            {!isCollapsed && (
              <li className="py-4">
                <div className="flex items-center justify-between pl-2">
                  <h2 className="text-xs font-semibold text-text-muted">Épicos</h2>
                  <IconLink to={`${base}/epicos/novo`} icon={Plus} label="Novo épico" />
                </div>
                {open.length === 0 ? (
                  <p className="px-2 text-text-muted">Nenhum épico aberto</p>
                ) : (
                  <ul className="space-y-0.5">
                    {open.map((epic) => (
                      <EpicItem key={epic.key} companyId={companyId} epic={epic} />
                    ))}
                  </ul>
                )}
              </li>
            )}
            <Item to={`${base}/bugs`} icon={Bug} label="Bugs globais" isCollapsed={isCollapsed}>
              <span
                className="rounded-full bg-surface-sunken px-2 py-0.5 text-xs text-text-muted"
                title={plural(openBugs, "bug aberto", "bugs abertos")}
              >
                {openBugs}
                <span className="sr-only"> {openBugs === 1 ? "aberto" : "abertos"}</span>
              </span>
            </Item>
            <Item
              to={`${base}/documentos`}
              icon={FileText}
              label="Documentos da empresa"
              isCollapsed={isCollapsed}
            />
            <Item
              to={`${base}/configuracao`}
              icon={Settings}
              label="Configuração"
              isCollapsed={isCollapsed}
            />
          </ul>
        )}
        <ul className="mt-auto border-t border-border pt-3">
          <Item to="/como-usar" icon={CircleHelp} label="Como usar" isCollapsed={isCollapsed}>
            <kbd
              className="rounded border border-border bg-surface px-1.5 font-mono text-xs"
              title="Tecla ?"
            >
              ?
            </kbd>
          </Item>
        </ul>
      </nav>
      <Announcer />
    </div>
  );
}
