import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the textarea fallback
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({ text, label, testId }: { text: string; label: string; testId: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function onClick() {
    setState((await writeClipboard(text)) ? "copied" : "failed");
  }

  // The button label already reads "Copied", so the live region only shows text when the copy failed.
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button type="button" variant="secondary" size="sm" data-testid={testId} onClick={() => void onClick()}>
        <Icon name="content_copy" size={14} />
        {state === "copied" ? "Copied" : label}
      </Button>
      <span aria-live="polite" role="status" data-testid={`${testId}-status`} className={state === "failed" ? "err" : "sr-only"}>
        {state === "copied" ? "Copied" : state === "failed" ? "Copy failed. Select the text and copy it manually." : ""}
      </span>
    </span>
  );
}
