import type * as React from "react";
import type { Priority } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

export interface FlagProps extends React.ComponentProps<"button"> {
  priority: Priority;
  /** Glyph size in px; the 28px button is the design's, a board card shows it at 20. */
  size?: number;
  /** A flag that only shows the priority (a board card): a span hidden from assistive tech, not a button. */
  decorative?: boolean;
}

// The priority flag: filled in the priority's colour unless there is none (the p-* classes in blocks.css).
export function Flag({ priority, size = 16, decorative = false, type = "button", className, style, ...props }: FlagProps) {
  const glyph = <Icon name="flag" size={size} filled={priority !== "none"} />;
  if (decorative) {
    return (
      <span
        aria-hidden="true"
        data-priority={priority}
        className={cn("flag cursor-default", `p-${priority}`, className)}
        style={style}
      >
        {glyph}
      </span>
    );
  }
  return (
    <button
      type={type}
      data-priority={priority}
      className={cn("flag", `p-${priority}`, className)}
      style={style}
      {...props}
    >
      {glyph}
    </button>
  );
}
