export const GLOBAL_EPIC_KEY = "EP-0";

export const isInGlobalEpic = ({ epicKey }: { epicKey: string | null }): boolean =>
  epicKey === GLOBAL_EPIC_KEY;
