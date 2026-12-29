import { z } from "zod";

export const TRACKS = ["completa", "simples"] as const;
export const PHASES_COMPLETA = [
  "planejar",
  "revisar",
  "executar",
  "conferir",
  "publicar",
  "subir",
  "encerrado",
] as const;
export const PHASES_SIMPLES = ["planejar", "revisar", "executar", "conferir", "encerrado"] as const;
export const PHASE_STATES = ["trabalho", "entregue"] as const;

export const trackSchema = z.enum(TRACKS);
export const phaseSchema = z.enum(PHASES_COMPLETA);
export const phaseStateSchema = z.enum(PHASE_STATES);

export type Track = z.infer<typeof trackSchema>;
export type Phase = z.infer<typeof phaseSchema>;
export type PhaseState = z.infer<typeof phaseStateSchema>;

export function phasesOf(track: Track): readonly Phase[] {
  return track === "completa" ? PHASES_COMPLETA : PHASES_SIMPLES;
}
