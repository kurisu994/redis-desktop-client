import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,filter] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-2xs hover:bg-primary/90 active:brightness-95",
        destructive:
          "bg-destructive text-white shadow-2xs hover:bg-destructive/90 active:brightness-95 focus-visible:ring-destructive/30 dark:focus-visible:ring-destructive/40",
        outline:
          "border border-border/80 bg-background/80 shadow-2xs hover:bg-accent/80 hover:text-accent-foreground active:bg-accent dark:border-white/[0.12] dark:bg-white/[0.06] dark:hover:bg-white/[0.1] dark:active:bg-white/[0.14]",
        secondary:
          "bg-secondary text-secondary-foreground shadow-2xs hover:bg-secondary/80 active:brightness-95",
        ghost:
          "hover:bg-accent/80 hover:text-accent-foreground active:bg-accent",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-7 rounded-[6px] px-3 text-[13px] has-[>svg]:px-2.5",
        xs: "h-5 gap-1 rounded-[4px] px-2 text-[11px] has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-6 gap-1.5 rounded-[5px] px-2.5 text-xs has-[>svg]:px-2 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-8 rounded-[7px] px-4 text-[13px] has-[>svg]:px-3 [&_svg:not([class*='size-'])]:size-4",
        icon: "size-7 rounded-[6px]",
        "icon-xs": "size-5 rounded-[4px] [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-6 rounded-[5px] [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-8 rounded-[7px] [&_svg:not([class*='size-'])]:size-4",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
