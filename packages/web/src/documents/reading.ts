import type { DocumentMeta } from "@flux/core";
import { createContext, type ReactNode, useContext } from "react";

export type Section = { id: string; anchor: string; text: string; level: number };

export type Reading = {
  companyId: string;
  epicKey: string | null;
  documents: readonly DocumentMeta[];
  keyLink: (key: string) => { to?: string; onClick?: () => void; title?: string };
  documentLink: (document: DocumentMeta) => string;
  sectionLink: (anchor: string) => string;
  sectionNote: (heading: string) => ReactNode;
  goTo: (anchor: string) => void;
  enlarge: (image: DocumentMeta) => void;
  isCompact?: boolean;
  idPrefix?: string;
};

const ReadingContext = createContext<Reading | null>(null);
export const ReadingProvider = ReadingContext.Provider;

export function useReading(): Reading {
  const reading = useContext(ReadingContext);
  if (!reading) throw new Error("O texto precisa estar dentro do leitor.");
  return reading;
}
