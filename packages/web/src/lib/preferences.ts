export function preference(key: string) {
  return {
    read: (): string | null => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    write: (value: string): void => {
      try {
        localStorage.setItem(key, value);
      } catch {}
    },
  };
}

export const lastCompany = preference("flux.empresa");
export const bugsView = preference("flux.bugs-visao");
export const collapsedSidebar = preference("flux.barra-recolhida");
