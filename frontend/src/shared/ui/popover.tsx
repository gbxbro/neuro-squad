import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

export function Popover(props: ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

export function PopoverTrigger(props: ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

export function PopoverAnchor(props: ComponentProps<typeof PopoverPrimitive.Anchor>) {
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />;
}

export interface PopoverContentProps extends ComponentProps<typeof PopoverPrimitive.Content> {
  unstyled?: boolean;
}

export function PopoverContent({
  className,
  align = "start",
  sideOffset = 8,
  unstyled = false,
  ...props
}: PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align={align}
        sideOffset={sideOffset}
        className={cn(
          "z-[140] outline-none",
          "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-in-95 data-[state=open]:zoom-in-95",
          !unstyled &&
            "w-72 rounded-[20px] surface-glass p-3 text-popover-foreground shadow-[0_18px_44px_-16px_rgba(17,19,23,0.3)] dark:shadow-[0_22px_50px_-14px_rgba(0,0,0,0.75)]",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
