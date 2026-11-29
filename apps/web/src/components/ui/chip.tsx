import type * as React from "react";
import { cn } from "@/lib/utils";

export interface ChipProps extends React.ComponentProps<"button"> {
  /** Pressed: the toggle is on. A chip that only removes a filter leaves it unset. */
  on?: boolean;
}

// The design's toggle chip (.chipt): the Overdue and Show done filters, and the removable active-filter chips.
export function Chip({ on, type = "button", className, ...props }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={on}
      className={cn("chipt", on && "on", className)}
      {...props}
    />
  );
}
