import { forwardRef, type ReactNode } from "react";

import { Button, type ButtonProps } from "@/shared/components/ui/Button";
import { cn } from "@/shared/lib/cn";

export interface IconButtonProps extends Omit<ButtonProps, "size" | "children"> {
  label: string;
  icon: ReactNode;
  size?: "sm" | "md";
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, icon, size = "md", variant = "outline", className, ...props }, ref) => {
    const dim = size === "sm" ? "h-9 w-9 min-h-[36px] min-w-[36px]" : "h-11 w-11";
    return (
      <Button
        ref={ref}
        type="button"
        variant={variant}
        size="icon"
        aria-label={label}
        title={label}
        className={cn(dim, className)}
        {...props}
      >
        {icon}
      </Button>
    );
  },
);
IconButton.displayName = "IconButton";
