import type * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.ComponentProps<"input"> {
  /** The 32px compact field (.inp.sm). `size` is already the native character-width attribute. */
  sm?: boolean;
}

export function Input({ className, type, sm = false, ...props }: InputProps) {
  return (
    <input
      type={type}
      className={cn("inp w-full aria-[invalid=true]:border-[var(--color-destructive)]", sm && "sm", className)}
      {...props}
    />
  );
}
