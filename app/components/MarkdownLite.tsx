"use client";

import React from "react";

interface MarkdownLiteProps {
  content: string;
  className?: string;
}

/**
 * Pure React JSX renderer supporting a safe subset of Markdown:
 * headings (`#`, `##`, `###`), ordered lists (`1.`), unordered lists (`-`/`*`),
 * bold (`**text**`), inline code (`` `code` ``), and paragraphs.
 * Pure React JSX rendering — never injects raw HTML.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded-md border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.85em] text-ink"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else {
      nodes.push(token);
    }
    lastIndex = tokenRegex.lastIndex;
    idx += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

type Block =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "ordered"; items: string[] }
  | { type: "unordered"; items: string[] }
  | { type: "paragraph"; lines: string[] };

function parseBlocks(raw: string): Block[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const blocks: Block[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) continue;

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
      blocks.push({ type: "heading", level, text: headingMatch[2].trim() });
      continue;
    }

    const orderedMatch = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (orderedMatch && orderedMatch[1]) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === "ordered") {
        last.items.push(orderedMatch[1].trim());
      } else {
        blocks.push({ type: "ordered", items: [orderedMatch[1].trim()] });
      }
      continue;
    }

    const unorderedMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (unorderedMatch && unorderedMatch[1]) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === "unordered") {
        last.items.push(unorderedMatch[1].trim());
      } else {
        blocks.push({ type: "unordered", items: [unorderedMatch[1].trim()] });
      }
      continue;
    }

    const last = blocks[blocks.length - 1];
    if (
      last &&
      last.type === "paragraph" &&
      i > 0 &&
      (lines[i - 1] ?? "").trim().length > 0
    ) {
      last.lines.push(trimmed);
    } else {
      blocks.push({ type: "paragraph", lines: [trimmed] });
    }
  }

  return blocks;
}

export function MarkdownLite({ content, className = "" }: MarkdownLiteProps) {
  const blocks = parseBlocks(content);

  if (blocks.length === 0) {
    return (
      <p className={`text-sm text-ink-muted ${className}`}>ยังไม่มีรายละเอียดขั้นตอน</p>
    );
  }

  return (
    <div className={`space-y-3.5 text-[15px] leading-relaxed text-ink-secondary ${className}`}>
      {blocks.map((block, bIdx) => {
        if (block.type === "heading") {
          if (block.level === 1) {
            return (
              <h3 key={`b-${bIdx}`} className="pt-1 text-lg font-bold text-ink">
                {renderInline(block.text, `b-${bIdx}`)}
              </h3>
            );
          }
          if (block.level === 2) {
            return (
              <h4 key={`b-${bIdx}`} className="pt-1 text-base font-semibold text-ink">
                {renderInline(block.text, `b-${bIdx}`)}
              </h4>
            );
          }
          return (
            <h5 key={`b-${bIdx}`} className="text-sm font-semibold text-ink">
              {renderInline(block.text, `b-${bIdx}`)}
            </h5>
          );
        }

        if (block.type === "ordered") {
          return (
            <ol key={`b-${bIdx}`} className="space-y-2.5 pl-0">
              {block.items.map((item, idx) => (
                <li key={`b-${bIdx}-li-${idx}`} className="flex items-start gap-3">
                  <span className="tabular-nums-mono mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-brand-border bg-brand-soft text-xs font-semibold text-brand-800 dark:text-brand-200">
                    {idx + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-ink-secondary">
                    {renderInline(item, `b-${bIdx}-li-${idx}`)}
                  </span>
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === "unordered") {
          return (
            <ul key={`b-${bIdx}`} className="space-y-2 pl-1">
              {block.items.map((item, idx) => (
                <li key={`b-${bIdx}-ul-${idx}`} className="flex items-start gap-2.5">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand dark:bg-brand-light"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 text-ink-secondary">
                    {renderInline(item, `b-${bIdx}-ul-${idx}`)}
                  </span>
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={`b-${bIdx}`} className="text-ink-secondary">
            {block.lines.map((line, lIdx) => (
              <React.Fragment key={`b-${bIdx}-l-${lIdx}`}>
                {lIdx > 0 && <br />}
                {renderInline(line, `b-${bIdx}-l-${lIdx}`)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
