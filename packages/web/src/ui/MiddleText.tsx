const TAIL = 8;

export function MiddleText({ text }: { text: string }) {
  if (text.length <= TAIL * 2) return <span title={text}>{text}</span>;
  return (
    <span title={text} className="flex min-w-0">
      <span className="truncate">{text.slice(0, -TAIL)}</span>
      <span className="shrink-0">{text.slice(-TAIL)}</span>
    </span>
  );
}
