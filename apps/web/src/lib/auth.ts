import { useQuery } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";

export const ME_KEY = ["me"] as const;

// Resolves to the signed-in user, or null when the session is missing (401).
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    retry: false,
    queryFn: () =>
      api.me().catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }),
  });
}
