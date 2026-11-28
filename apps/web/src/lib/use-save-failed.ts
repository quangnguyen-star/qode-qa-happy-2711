import { useCallback } from "react";
import { useToast } from "@/components/ui/toast";
import { saveFailed, TOAST_RETRY } from "@/lib/messages";

/** Returns a reporter that shows an error toast (the server message when there is one) whose Retry action re-runs the failed save. */
export function useSaveFailed(): (what: string, retry: () => void, err?: Error) => void {
  const toast = useToast();
  return useCallback(
    (what, retry, err) =>
      toast.show({
        message: err?.message || saveFailed(what),
        tone: "error",
        action: { label: TOAST_RETRY, onClick: retry },
      }),
    [toast],
  );
}
