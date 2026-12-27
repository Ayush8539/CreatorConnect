import { cva } from "class-variance-authority";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-text focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-50 active:translate-y-0 active:scale-[0.99]",
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-accent-fg border border-transparent hover:-translate-y-0.5 hover:bg-accent-hover",
        secondary:
          "bg-surface text-text-primary border border-border hover:-translate-y-0.5 hover:bg-surface-muted hover:border-border-strong",
        outline:
          "bg-transparent text-text-primary border border-border hover:bg-surface-muted hover:border-border-strong",
        ghost: "bg-transparent text-text-secondary hover:bg-surface-muted hover:text-text-primary",
        destructive:
          "bg-status-danger text-white border border-transparent hover:-translate-y-0.5 hover:opacity-90",
        link: "bg-transparent text-accent-text underline-offset-4 hover:underline rounded-sm px-1",
      },
      size: {
        sm: "h-9 px-4 text-xs min-h-[36px]",
        md: "h-11 px-5 text-sm min-h-[44px]",
        lg: "h-12 px-6 text-sm min-h-[48px]",
        icon: "h-11 w-11 min-h-[44px] min-w-[44px] p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);
