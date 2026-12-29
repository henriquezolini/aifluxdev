import { Link } from "react-router";
import { cx } from "../lib/class-names.ts";

const LOOK = "font-mono text-sm font-medium whitespace-nowrap";
const ACTIVE = "text-accent underline-offset-2 hover:underline";

export function Key({
  children,
  to,
  onClick,
}: {
  children: string;
  to?: string;
  onClick?: () => void;
}) {
  if (to !== undefined) {
    return (
      <Link to={to} className={cx(LOOK, ACTIVE)}>
        {children}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cx(LOOK, ACTIVE)}>
        {children}
      </button>
    );
  }
  return <span className={LOOK}>{children}</span>;
}
