import type * as React from "react";
import { cn } from "@/lib/utils";
import { Icon } from "./icon";

export interface TagProps extends React.ComponentProps<"span"> {
  /** Adds the remove control the design shows in the tag editor. */
  onRemove?: () => void;
  removeLabel?: string;
}

export function Tag({ onRemove, removeLabel, className, children, ...props }: TagProps) {
  return (
    <span className={cn("tag", className)} {...props}>
      {children}
      {onRemove && (
        <button
          type="button"
          className="link"
          aria-label={removeLabel ?? (typeof children === "string" ? `Remove tag ${children}` : "Remove tag")}
          onClick={onRemove}
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </span>
  );
}
