import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  side?: "right" | "left" | "bottom";
  children: ReactNode;
  trigger?: ReactNode;
}

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  side = "right",
  children,
  trigger,
}: DrawerProps) {
  const positionClass =
    side === "bottom"
      ? "inset-x-0 bottom-0 max-h-[85vh] rounded-t-window border-t"
      : side === "left"
        ? "inset-y-0 left-0 w-full max-w-md border-r"
        : "inset-y-0 right-0 w-full max-w-md border-l";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs" />
        <DialogPrimitive.Content
          className={cn(
            "fixed z-50 flex flex-col border-border bg-surface-raised p-6 text-text-primary shadow-popover outline-none",
            positionClass,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
            <div>
              <DialogPrimitive.Title className="text-lg font-semibold tracking-tight">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-sm text-text-secondary">
                  {description}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            <DialogPrimitive.Close
              aria-label="Close drawer"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted hover:text-text-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>
          <div className="mt-4 flex-1 overflow-y-auto">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
