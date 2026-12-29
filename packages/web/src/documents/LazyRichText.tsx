import { type ComponentProps, lazy } from "react";
import { PlainText } from "./PlainText.tsx";
import type RichText from "./RichText.tsx";

type RichTextType = typeof RichText;

let loaded: RichTextType | null = null;

const load = () =>
  import("./RichText.tsx").then((module) => {
    loaded = module.default;
    return module;
  });

export const loadedRichText = (): RichTextType | null => loaded;

export const richTextReady = (): Promise<unknown> => load().catch(() => null);

export const preloadRichText = (): void => {
  if (!loaded) void load().catch(() => {});
};

const OnlyText = ({ text }: ComponentProps<RichTextType>) => <PlainText text={text} />;

export const LazyRichText = lazy(() =>
  load().catch(() => ({ default: OnlyText as unknown as RichTextType })),
);
