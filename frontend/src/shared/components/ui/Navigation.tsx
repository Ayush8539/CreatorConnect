import * as TabsPrimitive from "@radix-ui/react-tabs";
import { Check, ChevronRight } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

export interface TabDefinition {
  id: string;
  label: string;
  content: ReactNode;
}

export function Tabs({
  tabs,
  value,
  onValueChange,
}: {
  tabs: TabDefinition[];
  value?: string;
  onValueChange?: (id: string) => void;
}) {
  return (
    <TabsPrimitive.Root
      value={value}
      defaultValue={tabs[0]?.id}
      onValueChange={onValueChange}
      className="space-y-4"
    >
      <TabsPrimitive.List className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((tab) => (
          <TabsPrimitive.Trigger
            key={tab.id}
            value={tab.id}
            className="relative whitespace-nowrap px-4 py-2.5 text-sm font-medium text-text-muted transition-colors hover:text-text-primary data-[state=active]:text-text-primary after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:scale-x-0 after:rounded-full after:bg-accent-text after:transition-transform data-[state=active]:after:scale-x-100"
          >
            {tab.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {tabs.map((tab) => (
        <TabsPrimitive.Content key={tab.id} value={tab.id} className="outline-none">
          {tab.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-text-muted">
      {items.map((item, idx) => (
        <Fragment key={item.label}>
          {idx > 0 ? <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /> : null}
          {item.href ? (
            <a href={item.href} className="hover:text-text-primary">
              {item.label}
            </a>
          ) : (
            <span className="font-medium text-text-primary">{item.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

export function Stepper({ steps, currentStep }: { steps: string[]; currentStep: number }) {
  return (
    <ol aria-label="Progress steps" className="flex flex-wrap items-center gap-3">
      {steps.map((step, idx) => {
        const done = idx < currentStep;
        const current = idx === currentStep;
        return (
          <li key={step} className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-full border font-mono text-xs font-semibold",
                done
                  ? "border-accent bg-accent text-accent-fg"
                  : current
                    ? "border-accent-text bg-accent-soft text-accent-text"
                    : "border-border bg-surface text-text-muted",
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : idx + 1}
            </span>
            <span
              className={cn(
                "text-sm",
                current || done ? "font-medium text-text-primary" : "text-text-muted",
              )}
            >
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
