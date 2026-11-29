import { Slot } from "@radix-ui/react-slot";
import { type VariantProps, cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

// The look is the design's .btn block in blocks.css; the variants only pick its modifier classes.
const buttonVariants = cva("btn", {
  variants: {
    variant: {
      primary: "",
      default: "",
      secondary: "sec",
      outline: "out",
      ghost: "ghost",
      danger: "danger",
      destructive: "danger",
    },
    size: {
      default: "",
      sm: "sm",
      icon: "ib",
      "icon-sm": "sm ib",
      tall: "tall",
    },
    selected: {
      true: "sel",
      false: "",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
    selected: false,
  },
});

export interface ButtonProps
  extends React.ComponentProps<"button">,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  selected,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, selected, className }))}
      {...props}
    />
  );
}

export { buttonVariants };
