import type * as React from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: IconName;
  "data-testid"?: string;
}

export interface SegmentedProps<T extends string>
  extends Omit<React.ComponentProps<"div">, "onChange" | "role" | "aria-label"> {
  /** The tablist's accessible name, for example "Todo views". */
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

// The design's view switcher (.vseg): a tablist whose selected tab is filled with the primary colour.
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
  ...props
}: SegmentedProps<T>) {
  return (
    <div role="tablist" aria-label={label} className={cn("vseg", className)} {...props}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          data-testid={option["data-testid"]}
          className={option.value === value ? "on" : undefined}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} size={16} />}
          {option.label}
        </button>
      ))}
    </div>
  );
}

export interface RadioProps extends Omit<React.ComponentProps<"button">, "role" | "aria-checked"> {
  on?: boolean;
}

// The design's pill radio (.radio): a button with role="radio" inside a RadioGroup.
export function Radio({ on = false, type = "button", className, ...props }: RadioProps) {
  return (
    <button
      type={type}
      role="radio"
      aria-checked={on}
      className={cn("radio", on && "on", className)}
      {...props}
    />
  );
}

export interface RadioGroupProps extends Omit<React.ComponentProps<"div">, "role" | "aria-label"> {
  label: string;
  /** Equal-width columns, as the design lays out Mode (3) and Style (4). */
  columns?: number;
}

export function RadioGroup({ label, columns, className, style, ...props }: RadioGroupProps) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("grid gap-1", className)}
      style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, ...style } : style}
      {...props}
    />
  );
}
