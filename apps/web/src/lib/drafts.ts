import { useCallback, useState } from "react";

// Unsent text lives for the browser session only: it survives navigation, not a reload or a new tab.
const memory = new Map<string, string>();

export function getDraft(key: string): string {
  return memory.get(key) ?? "";
}

export function setDraft(key: string, value: string) {
  if (value === "") memory.delete(key);
  else memory.set(key, value);
}

export function clearDrafts() {
  memory.clear();
}

/** useState backed by session memory: remounting with the same key restores the text. */
export function useDraft(key: string): [string, (value: string) => void] {
  const [value, setValue] = useState(() => getDraft(key));
  const update = useCallback(
    (next: string) => {
      setDraft(key, next);
      setValue(next);
    },
    [key],
  );
  return [value, update];
}
