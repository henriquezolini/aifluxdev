import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router";
import { LiveProvider } from "../api/live.tsx";
import { useCompanies, useCompany } from "../api/queries.ts";
import { collapsedSidebar, lastCompany } from "../lib/preferences.ts";
import { Drawer } from "../ui/Overlay.tsx";
import { MenuContext } from "./menu-context.ts";
import { Sidebar } from "./Sidebar.tsx";

const TYPING = "input, textarea, select, [contenteditable]";

function useHelpKey(): void {
  const navigate = useNavigate();
  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      const isTyping = event.target instanceof Element && event.target.closest(TYPING);
      if (event.key !== "?" || event.ctrlKey || event.metaKey || isTyping) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      navigate("/como-usar");
    };
    document.addEventListener("keydown", open);
    return () => document.removeEventListener("keydown", open);
  }, [navigate]);
}

function useSidebarCompany(): string | null {
  const { companyId = "" } = useParams();
  const { data: listed = [] } = useCompanies();
  const { data: current, isLoading } = useCompany(companyId);
  if (current) return current.id;
  if (isLoading) return null;
  const last = lastCompany.read();
  return (listed.find(({ id }) => id === last) ?? listed[0])?.id ?? null;
}

export function Shell() {
  const [isMenuOpen, setMenuOpen] = useState(false);
  const [isCollapsed, setCollapsed] = useState(() => collapsedSidebar.read() === "sim");
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const shownPath = useRef(pathname);
  const companyId = useSidebarCompany();
  useHelpKey();

  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    setMenuOpen(false);
    window.scrollTo(0, 0);
    main.current?.focus();
  }, [pathname]);

  const toggle = () => {
    collapsedSidebar.write(isCollapsed ? "nao" : "sim");
    setCollapsed(!isCollapsed);
  };

  return (
    <LiveProvider companyId={companyId}>
      <MenuContext value={() => setMenuOpen(true)}>
        <a
          href="#conteudo"
          className="sr-only z-50 rounded-md bg-text px-3 py-2 text-text-inverse focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Pular para o conteúdo
        </a>
        <div className="flex min-h-dvh">
          <aside
            className={`sticky top-0 hidden h-dvh shrink-0 border-r border-border bg-surface-raised lg:block print:hidden ${isCollapsed ? "w-15" : "w-64"}`}
          >
            <Sidebar companyId={companyId} isCollapsed={isCollapsed} onToggle={toggle} />
          </aside>
          <main id="conteudo" ref={main} tabIndex={-1} className="min-w-0 grow outline-none">
            <Outlet />
          </main>
        </div>
        {isMenuOpen && (
          <Drawer side="left" title="Menu" onClose={() => setMenuOpen(false)}>
            <Sidebar companyId={companyId} />
          </Drawer>
        )}
      </MenuContext>
    </LiveProvider>
  );
}
