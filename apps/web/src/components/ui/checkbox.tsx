import type * as React from "react";
import { cn } from "@/lib/utils";

export interface CheckboxProps extends Omit<React.ComponentProps<"input">, "type" | "size"> {
  /** "sm" is the 18px box the subtask and workflow rows use. */
  size?: "default" | "sm";
  /** Rounded square (.sq) instead of the round done tick. */
  square?: boolean;
}

// A native checkbox drawn by the design's .ck block; the caller supplies the accessible name.
export function Checkbox({ size = "default", square = false, className, ...props }: CheckboxProps) {
  return (
    <input
      type="checkbox"
      className={cn("ck", size === "sm" && "sm", square && "sq", className)}
      {...props}
    />
  );
}
