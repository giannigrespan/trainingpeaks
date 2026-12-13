export const MAX_COACH_ANALYSIS_CHARS = 20_000;

export function parseCoachAnalysisBody(
  body: unknown
): { ok: true; text: string } | { ok: false; error: string } {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "JSON body must be an object with a text field" };
  }

  const text = (body as { text?: unknown }).text;
  if (typeof text !== "string") {
    return { ok: false, error: "text must be a non-empty string" };
  }
  if (text.length > MAX_COACH_ANALYSIS_CHARS) {
    return {
      ok: false,
      error: `text must be at most ${MAX_COACH_ANALYSIS_CHARS} characters`,
    };
  }

  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "text must be a non-empty string" };
  }
  return { ok: true, text: trimmed };
}

export function hasCoachAnalysis(
  value: unknown
): value is { text: string; updatedAt?: string | Date; source?: string } {
  if (value === null || typeof value !== "object") return false;
  const text = (value as { text?: unknown }).text;
  return typeof text === "string" && text.trim().length > 0;
}

export function toAgentRideSummary<T extends { _id: { toString(): string } }>(
  activity: T & { coachAnalysis?: unknown }
): Omit<T, "coachAnalysis"> & { id: string; hasCoachAnalysis: boolean } {
  const { coachAnalysis, ...rest } = activity;
  return {
    ...(rest as Omit<T, "coachAnalysis">),
    id: activity._id.toString(),
    hasCoachAnalysis: hasCoachAnalysis(coachAnalysis),
  };
}

export interface InlineSpan {
  bold: boolean;
  text: string;
}

const BOLD_SOURCE = "\\*\\*(.+?)\\*\\*|__(.+?)__";

/** Splits a line into plain and bold spans. Does not interpret HTML. */
export function parseInlineMarkdown(text: string): InlineSpan[] {
  const re = new RegExp(BOLD_SOURCE, "g");
  const spans: InlineSpan[] = [];
  let last = 0;
  let match: RegExpExecArray | null = re.exec(text);

  while (match) {
    const index = match.index;
    if (index > last) {
      spans.push({ bold: false, text: text.slice(last, index) });
    }
    spans.push({ bold: true, text: match[1] ?? match[2] ?? "" });
    last = index + match[0].length;
    match = re.exec(text);
  }

  if (last < text.length) {
    spans.push({ bold: false, text: text.slice(last) });
  }
  if (spans.length === 0) {
    spans.push({ bold: false, text });
  }
  return spans;
}

export type CoachMarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "list"; items: string[] }
  | { type: "paragraph"; lines: string[] };

const HEADING_RE = /^(#{1,3})\s+(\S.*)$/;
const BULLET_RE = /^\s*[-*+]\s+(\S.*)$/;

/**
 * Minimal Markdown: headings, paragraphs, bold, and bullet lists.
 * Raw HTML is left as text for the renderer to escape.
 */
export function parseCoachMarkdown(markdown: string): CoachMarkdownBlock[] {
  const blocks: CoachMarkdownBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push({ type: "paragraph", lines: paragraph });
    paragraph = [];
  };

  const flushList = () => {
    if (!list || list.length === 0) {
      list = null;
      return;
    }
    blocks.push({ type: "list", items: list });
    list = null;
  };

  for (const rawLine of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.trimEnd();
    if (line.trim() === "") {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = HEADING_RE.exec(line.trim());
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({
        type: "heading",
        level: heading[1].length as 1 | 2 | 3,
        text: heading[2],
      });
      continue;
    }

    const bullet = BULLET_RE.exec(line);
    if (bullet) {
      flushParagraph();
      if (!list) list = [];
      list.push(bullet[1].trim());
      continue;
    }

    flushList();
    paragraph.push(line.trim());
  }

  flushParagraph();
  flushList();
  return blocks;
}
