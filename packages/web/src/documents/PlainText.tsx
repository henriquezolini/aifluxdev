export function PlainText({ text }: { text: string }) {
  return (
    <div className="space-y-3 leading-6 wrap-break-word whitespace-pre-line">
      {text
        .trim()
        .split(/\n\s*\n/)
        .map((paragraph, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: os parágrafos são estáticos
          <p key={index}>{paragraph}</p>
        ))}
    </div>
  );
}
