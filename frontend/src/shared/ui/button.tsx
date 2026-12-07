import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-all duration-150 outline-none select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--model-accent)]/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background",
  {
    variants: {
      variant: {
        default:
          "rounded-xl bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 active:scale-[0.99]",
        glass:
          "rounded-xl surface-glass text-foreground hover:bg-card/90 dark:hover:bg-card/85 hover:border-foreground/15 active:scale-[0.99]",
        pill:
          "rounded-full surface-glass text-foreground hover:bg-card/90 dark:hover:bg-card/85 data-[active=true]:bg-primary data-[active=true]:text-primary-foreground data-[active=true]:border-transparent data-[active=true]:shadow-sm",
        secondary:
          "rounded-xl bg-secondary text-secondary-foreground hover:bg-secondary/80",
        outline:
          "rounded-xl border border-border bg-transparent text-foreground hover:bg-accent hover:text-accent-foreground",
        ghost:
          "rounded-xl bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground",
        destructive:
          "rounded-xl bg-destructive/12 text-destructive border border-destructive/30 hover:bg-destructive/20 dark:bg-destructive/18 dark:text-red-300 dark:border-destructive/40",
        success:
          "rounded-xl bg-emerald-500/12 text-emerald-700 border border-emerald-500/30 hover:bg-emerald-500/20 dark:bg-emerald-500/16 dark:text-emerald-300 dark:border-emerald-500/35",
      },
      size: {
        default: "h-9 px-4 py-2 text-[13px]",
        sm: "h-8 px-3 py-1.5 text-xs",
        xs: "h-7 px-2.5 py-1 text-[11px]",
        lg: "h-10 px-5 py-2.5 text-sm",
        icon: "h-9 w-9 p-0",
        "icon-sm": "h-8 w-8 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps extends ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, type = "button", ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
