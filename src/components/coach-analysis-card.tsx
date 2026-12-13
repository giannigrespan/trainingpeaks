import { format } from "date-fns";
import { it } from "date-fns/locale";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  parseCoachMarkdown,
  parseInlineMarkdown,
  type CoachMarkdownBlock,
} from "@/lib/coach-analysis";

export interface CoachAnalysisView {
  text: string;
  updatedAt?: string | Date;
  source?: string;
}

function parseUpdatedAt(value: string | Date | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function InlineMarkdown({ text, id }: { text: string; id: string }) {
  return (
    <>
      {parseInlineMarkdown(text).map((span, index) =>
        span.bold ? (
          <strong
            key={`${id}-${index}`}
            className="font-semibold text-gray-900 dark:text-gray-100"
          >
            {span.text}
          </strong>
        ) : (
          <span key={`${id}-${index}`}>{span.text}</span>
        )
      )}
    </>
  );
}

const HEADING_CLASS: Record<1 | 2 | 3, string> = {
  1: "text-base font-semibold text-gray-900 dark:text-gray-100",
  2: "text-sm font-semibold text-gray-900 dark:text-gray-100",
  3: "text-sm font-medium text-gray-900 dark:text-gray-100",
};

function MarkdownBlock({ block, index }: { block: CoachMarkdownBlock; index: number }) {
  if (block.type === "heading") {
    return (
      <p className={HEADING_CLASS[block.level]}>
        <InlineMarkdown id={`h-${index}`} text={block.text} />
      </p>
    );
  }

  if (block.type === "list") {
    return (
      <ul className="list-disc space-y-1 pl-5">
        {block.items.map((item, itemIndex) => (
          <li key={itemIndex}>
            <InlineMarkdown id={`li-${index}-${itemIndex}`} text={item} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <p>
      {block.lines.map((line, lineIndex) => (
        <span key={lineIndex}>
          {lineIndex > 0 ? <br /> : null}
          <InlineMarkdown id={`p-${index}-${lineIndex}`} text={line} />
        </span>
      ))}
    </p>
  );
}

export function CoachAnalysisCard({ analysis }: { analysis: CoachAnalysisView }) {
  const updated = parseUpdatedAt(analysis.updatedAt);
  const blocks = parseCoachMarkdown(analysis.text);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Analisi del coach</CardTitle>
        {updated ? (
          <time
            dateTime={updated.toISOString()}
            className="text-xs text-gray-500 dark:text-gray-400"
          >
            Aggiornata il {format(updated, "d MMMM yyyy, HH:mm", { locale: it })}
          </time>
        ) : null}
      </CardHeader>
      <CardContent>
        <div className="space-y-3 break-words text-sm leading-relaxed text-gray-700 dark:text-gray-300">
          {blocks.map((block, index) => (
            <MarkdownBlock key={index} block={block} index={index} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
