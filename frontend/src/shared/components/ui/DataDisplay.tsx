import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { ArrowDownUp, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { Button } from "@/shared/components/ui/Button";
import { cn } from "@/shared/lib/cn";

export interface TableColumn<T> {
  key: keyof T & string;
  label: string;
  sortable?: boolean;
  render?: (row: T) => ReactNode;
}

export function SortableTable<T extends { id: string }>({
  columns,
  rows,
}: {
  columns: TableColumn<T>[];
  rows: T[];
}) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const sorted = useMemo(() => {
    if (!sortKey) return rows;
    return [...rows].sort((a, b) => {
      const av = String(a[sortKey as keyof T] ?? "");
      const bv = String(b[sortKey as keyof T] ?? "");
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    });
  }, [rows, sortKey, sortDir]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  return (
    <>
      <div className="hidden overflow-hidden rounded-[20px] border border-border bg-surface md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-border bg-surface-muted/60">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className="px-4 py-3 font-mono text-xs font-medium text-text-muted"
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1.5 hover:text-text-primary"
                    >
                      <span>{col.label}</span>
                      <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((row) => (
              <tr key={row.id} className="transition-colors hover:bg-surface-muted/50">
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3 text-text-primary">
                    {col.render ? col.render(row) : String(row[col.key] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 md:hidden">
        {sorted.map((row) => (
          <div
            key={row.id}
            className="space-y-2 rounded-lg border border-border bg-surface p-4 text-sm"
          >
            {columns.map((col) => (
              <div key={col.key} className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs text-text-muted">{col.label}</span>
                <span className="text-right font-medium text-text-primary">
                  {col.render ? col.render(row) : String(row[col.key] ?? "")}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

export function StatTile({
  label,
  value,
  hint,
  accent = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-[20px] border border-border bg-surface p-5">
      <p className="font-mono text-xs uppercase tracking-wider text-text-muted">{label}</p>
      <p
        className={cn(
          "mt-2 text-3xl font-bold tracking-tight tabular-nums",
          accent ? "text-accent-text" : "text-text-primary",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 font-mono text-xs text-text-muted">{hint}</p> : null}
    </div>
  );
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  title: string;
  detail?: string;
}

export function Timeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="relative space-y-5 border-l border-border pl-5">
      {events.map((ev) => (
        <li key={ev.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-accent-text bg-surface"
          />
          <time className="block font-mono text-xs text-text-muted">{ev.timestamp}</time>
          <p className="mt-0.5 text-sm font-medium text-text-primary">{ev.title}</p>
          {ev.detail ? <p className="mt-0.5 text-xs text-text-secondary">{ev.detail}</p> : null}
        </li>
      ))}
    </ol>
  );
}

export interface AccordionItemData {
  id: string;
  question: string;
  answer: string;
}

export function Accordion({ items }: { items: AccordionItemData[] }) {
  return (
    <AccordionPrimitive.Root
      type="single"
      collapsible
      className="divide-y divide-border rounded-[20px] border border-border bg-surface"
    >
      {items.map((item) => (
        <AccordionPrimitive.Item key={item.id} value={item.id} className="px-5">
          <AccordionPrimitive.Header>
            <AccordionPrimitive.Trigger className="group flex w-full items-center justify-between gap-4 py-4 text-left text-base font-medium text-text-primary hover:text-accent-text">
              <span>{item.question}</span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-text-muted transition-transform duration-200 group-data-[state=open]:rotate-180"
                aria-hidden="true"
              />
            </AccordionPrimitive.Trigger>
          </AccordionPrimitive.Header>
          <AccordionPrimitive.Content className="pb-4 text-sm leading-relaxed text-text-secondary">
            {item.answer}
          </AccordionPrimitive.Content>
        </AccordionPrimitive.Item>
      ))}
    </AccordionPrimitive.Root>
  );
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Previous
      </Button>
      <span className="font-mono text-xs tabular-nums text-text-muted">
        Page {page} of {totalPages}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Button>
    </nav>
  );
}

export function KeyValueList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-border rounded-lg border border-border bg-surface">
      {items.map((item) => (
        <div key={item.label} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
          <dt className="font-mono text-xs text-text-muted">{item.label}</dt>
          <dd className="text-right font-medium text-text-primary">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
