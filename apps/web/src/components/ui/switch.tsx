import type * as React from "react";
import { cn } from "@/lib/utils";

export interface SwitchProps extends Omit<React.ComponentProps<"input">, "type" | "role"> {
  /** Text beside the track. Leave it out when a separate label points at the input's id. */
  label?: React.ReactNode;
  /** Classes for the wrapping label; everything else lands on the input. */
  className?: string;
}

// The design's .hp-sw toggle. The input stays a checkbox with role="switch", so it is a real form control.
export function Switch({ label, className, ...props }: SwitchProps) {
  return (
    <label className={cn("hp-sw", className)}>
      <input type="checkbox" role="switch" {...props} />
      <i aria-hidden="true" />
      {label !== undefined && <span>{label}</span>}
    </label>
  );
}
