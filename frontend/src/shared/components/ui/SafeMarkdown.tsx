import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

function isSafeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRegex.exec(text);
  let idx = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0] ?? "";
    const tokenKey = `${keyPrefix}-${idx++}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={tokenKey}
          className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[0.85em] text-text-primary"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={tokenKey} className="font-semibold text-text-primary">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={tokenKey} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const label = linkMatch?.[1];
      const href = linkMatch?.[2];
      if (label !== undefined && href !== undefined) {
        const safeHref = isSafeExternalUrl(href);
        if (safeHref) {
          parts.push(
            <a
              key={tokenKey}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-text-primary underline decoration-accent underline-offset-4 hover:opacity-80"
            >
              {label}
            </a>,
          );
        } else {
          parts.push(<span key={tokenKey}>{label}</span>);
        }
      } else {
        parts.push(token);
      }
    }

    lastIndex = match.index + token.length;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export function SafeMarkdown({ content, className }: { content: string; className?: string }) {
  const normalized = content.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return <p className="text-sm text-text-muted">No project overview provided yet.</p>;
  }

  const lines = normalized.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";

    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (line.trim().startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`block-${blockKey++}`}
          className="overflow-x-auto rounded-lg border border-border bg-surface-muted p-3.5 font-mono text-xs text-text-primary"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    if (line.startsWith("### ")) {
      blocks.push(
        <h4
          key={`block-${blockKey++}`}
          className="pt-2 text-base font-semibold tracking-tight text-text-primary"
        >
          {renderInlineMarkdown(line.slice(4), `h4-${blockKey}`)}
        </h4>,
      );
      i += 1;
      continue;
    }

    if (line.startsWith("## ")) {
      blocks.push(
        <h3
          key={`block-${blockKey++}`}
          className="pt-3 text-lg font-semibold tracking-tight text-text-primary"
        >
          {renderInlineMarkdown(line.slice(3), `h3-${blockKey}`)}
        </h3>,
      );
      i += 1;
      continue;
    }

    if (line.startsWith("# ")) {
      blocks.push(
        <h2
          key={`block-${blockKey++}`}
          className="pt-3 text-xl font-bold tracking-tight text-text-primary"
        >
          {renderInlineMarkdown(line.slice(2), `h2-${blockKey}`)}
        </h2>,
      );
      i += 1;
      continue;
    }

    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").startsWith("> ")) {
        quoteLines.push((lines[i] ?? "").slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`block-${blockKey++}`}
          className="border-l-2 border-accent pl-4 text-sm italic text-text-secondary"
        >
          {renderInlineMarkdown(quoteLines.join(" "), `q-${blockKey}`)}
        </blockquote>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`block-${blockKey++}`}
          className="list-disc space-y-1.5 pl-5 text-sm text-text-secondary"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item, `ul-${blockKey}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i] ?? "")) {
        items.push((lines[i] ?? "").replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`block-${blockKey++}`}
          className="list-decimal space-y-1.5 pl-5 text-sm text-text-secondary"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item, `ol-${blockKey}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i] ?? "";
      if (
        cur.trim() === "" ||
        cur.trim().startsWith("```") ||
        cur.startsWith("# ") ||
        cur.startsWith("## ") ||
        cur.startsWith("### ") ||
        cur.startsWith("> ") ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }

    blocks.push(
      <p key={`block-${blockKey++}`} className="text-sm leading-relaxed text-text-secondary">
        {renderInlineMarkdown(paraLines.join(" "), `p-${blockKey}`)}
      </p>,
    );
  }

  return <div className={cn("space-y-3", className)}>{blocks}</div>;
}
