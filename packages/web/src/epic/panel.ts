import type { Action, ActionCode, DecisionName, DocType, EpicDetail } from "@flux/core";

export type Panel =
  | { kind: "decisao"; name: DecisionName }
  | { kind: "pendencia"; key: string }
  | { kind: "documento"; type: DocType; anchor?: string }
  | { kind: "pedir" }
  | { kind: "pedido"; key: string }
  | { kind: "bugs" }
  | { kind: "comentarios" };

export const documentOf = ({ target }: Action): DocType | null =>
  target?.kind === "documento" ? ((target.ref.split("/")[1] as DocType | undefined) ?? null) : null;

const READING: readonly ActionCode[] = ["ler_plano", "ler_conferencia", "enviar_pedido"];

export const isReading = ({ code }: Action): boolean => READING.includes(code);

export function panelFor(
  code: string,
  ref: string | null,
  { nextActions, choices, blockedActions }: EpicDetail,
): Panel | null {
  const choice = choices.find((item) => item.code === code);
  if (choice) {
    const isBlocked = choice.name !== "foco-da-conferencia" && blockedActions[choice.name];
    return isBlocked ? null : { kind: "decisao", name: choice.name };
  }
  const action = nextActions.find(
    (item) => item.code === code && (ref === null || item.target?.ref === ref),
  );
  if (!action) return null;
  if (action.code === "decidir_bugs_abertos" || action.code === "escolher_bugs")
    return { kind: "bugs" };
  if (action.code === "revisar_comentarios") return { kind: "comentarios" };
  if (action.target?.kind === "pendencia") return { kind: "pendencia", key: action.target.ref };
  if (action.target?.kind === "pedido") return { kind: "pedido", key: action.target.ref };
  const type = documentOf(action);
  return type && { kind: "documento", type };
}
