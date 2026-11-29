import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export interface ShellList {
  id: string;
  name: string;
}

export interface ShellListValue {
  selected: ShellList | null;
  select(l: ShellList | null): void;
}

const ShellListContext = createContext<ShellListValue>({ selected: null, select: () => undefined });

/** Holds the list the current page is showing so the Today band can name it. AppShell mounts this. */
export function ShellListProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<ShellList | null>(null);
  const select = useCallback((next: ShellList | null) => {
    setSelected((prev) => (prev?.id === next?.id && prev?.name === next?.name ? prev : next));
  }, []);
  const value = useMemo(() => ({ selected, select }), [selected, select]);
  return <ShellListContext.Provider value={value}>{children}</ShellListContext.Provider>;
}

/** Outside a provider the hook reads "no list" and select does nothing, so pages render alone in tests. */
export function useShellList(): ShellListValue {
  return useContext(ShellListContext);
}
