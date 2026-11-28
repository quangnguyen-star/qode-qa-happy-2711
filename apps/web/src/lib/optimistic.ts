import type { QueryClient, QueryKey } from "@tanstack/react-query";

type Snapshot = [QueryKey, unknown][];

/**
 * Apply `update` to every cached query under `key` and return a function that puts the
 * previous data back. Queries with no data yet are left alone.
 */
export async function patchCached<T>(
  queryClient: QueryClient,
  key: QueryKey,
  update: (data: T) => T,
): Promise<() => void> {
  await queryClient.cancelQueries({ queryKey: key });
  const snapshot: Snapshot = queryClient.getQueriesData<T>({ queryKey: key });
  for (const [k, data] of snapshot) {
    if (data !== undefined) queryClient.setQueryData<T>(k, update(data as T));
  }
  return () => {
    for (const [k, data] of snapshot) queryClient.setQueryData(k, data);
  };
}

/** Patch one todo wherever it sits in a cached list. */
export function patchTodo<T extends { id: string }>(id: string, change: Partial<T>) {
  return (data: T[]): T[] => (Array.isArray(data) ? data.map((t) => (t.id === id ? { ...t, ...change } : t)) : data);
}
