import { stateLabel, type TaskCard } from "@flux/core";
import { useEffect, useRef, useState } from "react";

export function useMoves(cards: readonly TaskCard[]): string {
  const known = useRef(new Map<string, string>());
  const [message, setMessage] = useState("");
  useEffect(() => {
    const moved = cards.filter((card) => {
      const before = known.current.get(card.key);
      return before !== undefined && before !== stateLabel(card);
    });
    known.current = new Map(cards.map((card) => [card.key, stateLabel(card)]));
    if (moved.length === 0) return;
    setMessage(moved.map((card) => `${card.key} foi para ${stateLabel(card)}`).join(". "));
  }, [cards]);
  return message;
}
