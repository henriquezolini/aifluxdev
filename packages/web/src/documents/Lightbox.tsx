import type { DocumentMeta } from "@flux/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { cx } from "../lib/class-names.ts";
import { IconButton } from "../ui/Button.tsx";
import { FullDialog } from "../ui/Overlay.tsx";
import { contentUrl } from "./links.ts";

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

export function Lightbox({
  images,
  shown,
  version,
  onShow,
  onClose,
  footer,
}: {
  images: readonly DocumentMeta[];
  shown: DocumentMeta;
  version?: number;
  onShow: (image: DocumentMeta) => void;
  onClose: () => void;
  footer?: ReactNode;
}) {
  const [zoomed, setZoomed] = useState<string | null>(null);
  const isReal = zoomed === shown.id;
  const position = images.findIndex(({ id }) => id === shown.id);
  const move = (step: number) => {
    const target = images[(position + step + images.length) % images.length];
    if (target) onShow(target);
  };
  useEffect(() => {
    const step = (event: KeyboardEvent) => {
      const by = STEPS[event.key];
      const isCovered = document.querySelectorAll("dialog[open]").length > 1;
      if (by === undefined || isCovered || images.length < 2) return;
      event.preventDefault();
      move(by);
    };
    document.addEventListener("keydown", step);
    return () => document.removeEventListener("keydown", step);
  });
  return (
    <FullDialog
      title={shown.title}
      onClose={onClose}
      footer={footer}
      tools={
        images.length > 1 && (
          <>
            <IconButton icon={ChevronLeft} label="Imagem anterior" onClick={() => move(-1)} />
            <span className="text-text-muted tabular-nums">
              {position + 1} de {images.length}
            </span>
            <IconButton icon={ChevronRight} label="Próxima imagem" onClick={() => move(1)} />
          </>
        )
      }
    >
      <button
        type="button"
        key={shown.id}
        aria-pressed={isReal}
        aria-label={isReal ? "Ajustar à janela" : "Ver no tamanho real"}
        title={isReal ? "Ajustar à janela" : "Ver no tamanho real"}
        onClick={() => setZoomed(isReal ? null : shown.id)}
        className={cx(
          "flex -outline-offset-2",
          isReal
            ? "w-max cursor-zoom-out"
            : "size-full cursor-zoom-in items-center justify-center overflow-hidden",
        )}
      >
        <img
          src={contentUrl(shown, version)}
          alt={shown.description || shown.title}
          className={isReal ? "max-w-none" : "max-h-full max-w-full object-contain"}
        />
      </button>
    </FullDialog>
  );
}
