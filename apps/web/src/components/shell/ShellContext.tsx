import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { ShellPrefs } from "@/components/shell/Drawer";

export interface ShellList {
  id: string;
  name: string;
}

export interface ShellListValue {
  selected: ShellList | null;
  select(l: ShellList | null): void;
  /** The device preferences behind Hide done, Focus mode and Compact: one source for the List chip and the drawer. */
  prefs: ShellPrefs;
  togglePref(key: keyof ShellPrefs): void;
}

const NO_PREFS: ShellPrefs = { hideDone: false, focus: false, compact: false };

const ShellListContext = createContext<ShellListValue>({ selected: null, select: () => undefined, prefs: NO_PREFS, togglePref: () => undefined });

interface ShellListProviderProps {
  children: ReactNode;
  /** AppShell owns the preferences (it also feeds the drawer), so the provider only republishes them. */
  prefs?: ShellPrefs;
  onTogglePref?: (key: keyof ShellPrefs) => void;
}

/** Holds the list the current page is showing so the Today band can name it, and the shell preferences. AppShell mounts this. */
export function ShellListProvider({ children, prefs = NO_PREFS, onTogglePref }: ShellListProviderProps) {
  const [selected, setSelected] = useState<ShellList | null>(null);
  const select = useCallback((next: ShellList | null) => {
    setSelected((prev) => (prev?.id === next?.id && prev?.name === next?.name ? prev : next));
  }, []);
  const togglePref = useCallback((key: keyof ShellPrefs) => onTogglePref?.(key), [onTogglePref]);
  const value = useMemo(() => ({ selected, select, prefs, togglePref }), [selected, select, prefs, togglePref]);
  return <ShellListContext.Provider value={value}>{children}</ShellListContext.Provider>;
}

/** Outside a provider the hook reads "no list" and the default preferences, and select and togglePref do nothing, so pages render alone in tests. */
export function useShellList(): ShellListValue {
  return useContext(ShellListContext);
}
