import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { cx } from "../lib/class-names.ts";
import { IconButton } from "./Button.tsx";

type OverlayProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  meta?: ReactNode;
  tools?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  contentKey?: string;
  onStep?: (step: 1 | -1) => void;
};

const STEPS: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1 };
const USES_ARROWS = "input, textarea, select, [role='tab']";

const PLACES = {
  center: "bg-surface-raised m-auto max-h-[85dvh] w-full max-w-lg rounded-lg",
  full: "bg-surface-raised m-auto h-11/12 max-h-none w-11/12 max-w-7xl rounded-lg",
  right: "bg-surface-raised my-0 mr-0 ml-auto h-dvh max-h-none w-full max-w-2xl",
  wide: "bg-surface-raised my-0 mr-0 ml-auto h-dvh max-h-none w-11/12 max-w-6xl print:absolute print:bottom-auto print:h-auto print:w-full print:max-w-none print:overflow-visible print:shadow-none print:backdrop:hidden",
  left: "bg-surface-raised my-0 mr-auto ml-0 h-dvh max-h-none w-72 max-w-[85vw]",
} as const;

export const PRINTS_PANEL_ONLY = "print:has-[>dialog]:[&>:not(dialog)]:hidden";

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';

function Overlay({
  place,
  title,
  onClose,
  children,
  meta,
  tools,
  actions,
  footer,
  contentKey,
  onStep,
}: OverlayProps & { place: keyof typeof PLACES }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    const before = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  const heading = (
    <h2 id={titleId} className="text-base font-semibold wrap-break-word">
      {title}
    </h2>
  );

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== ref.current) return;
        event.preventDefault();
        onClose();
      }}
      onClick={({ target }) => target === ref.current && onClose()}
      onKeyDown={(event) => {
        if ((event.target as Element).closest("dialog") !== ref.current) return;
        const step = STEPS[event.key];
        const hasModifier = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
        if (step && onStep && !hasModifier && !(event.target as Element).closest(USES_ARROWS)) {
          event.preventDefault();
          onStep(step);
        }
        if (event.key !== "Tab") return;
        const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
        const edge = event.shiftKey ? items[0] : items.at(-1);
        if (document.activeElement !== edge) return;
        event.preventDefault();
        (event.shiftKey ? items.at(-1) : items[0])?.focus();
      }}
      className={cx("p-0 text-text shadow-xl backdrop:bg-overlay", PLACES[place])}
    >
      <div className="flex h-full max-h-[inherit] flex-col print:block">
        <header className="border-b border-border py-3 pr-4 pl-6 [&_button]:print:hidden">
          <div className="flex items-center justify-between gap-4">
            {meta ?? heading}
            <div className="flex shrink-0 items-center gap-1">
              {tools}
              <IconButton icon={X} label="Fechar" onClick={onClose} />
            </div>
          </div>
          {meta && (
            <div className="mt-1 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 grow basis-56 py-1.5">{heading}</div>
              {actions}
            </div>
          )}
        </header>
        <div
          key={contentKey}
          tabIndex={onStep && 0}
          className="-outline-offset-2 min-h-0 grow overflow-y-auto px-6 py-5 print:overflow-visible"
        >
          {children}
        </div>
        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface px-6 py-3 print:hidden">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}

export const Dialog = (props: OverlayProps) => <Overlay place="center" {...props} />;

export const FullDialog = (props: OverlayProps) => <Overlay place="full" {...props} />;

export const Drawer = ({
  side = "right",
  ...props
}: OverlayProps & { side?: "left" | "right" | "wide" }) => <Overlay place={side} {...props} />;
