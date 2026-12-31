import { MarkdownToken, tokenizeMarkdown } from "./tokenizeMarkdown";

/** Quote marks, list numbers and checkboxes, and callout markers before a line's text. */
const LINE_MARKERS =
  /^(?:\s|>|(?:[-*+]|\d+[.)])\s(?:\[[^\]]\]\s)?|\[![^\]]*\][+-]?)+/;

/** Lines that start a new block and cannot continue the paragraph above. */
const NEW_BLOCK = /^[\s>]*(?:$|[-*+]\s|\d+[.)]\s|#|\|)/;

function normalizeCodePoint(ch: string): string {
  // Normalize code-point-by-code-point while preserving combining marks (\p{M})
  // for Indic and accented scripts, collapsing Greek final sigma and Turkish İ
  // dot-above so rendered and source text match consistently.
  if (ch === "İ") {
    return "i";
  }
  return ch
    .toLowerCase()
    .replace(/ς/g, "σ")
    .replace(/[^\p{L}\p{N}\p{M}]/gu, "");
}

/** Lowercased letters and digits only, so formatting punctuation never blocks matching. */
export function normalizeMatchText(text: string): string {
  let out = "";
  for (const ch of text) {
    out += normalizeCodePoint(ch);
  }
  return out;
}

function visibleTextPreservingNewlines(source: string): string {
  const parts: string[] = [];
  for (const token of tokenizeMarkdown(source)) {
    if (token.kind === "code-block") {
      // Preserve opening/closing fence newlines using body offsets from the tokenizer
      const bodyStart = token.visibleFrom ?? token.from;
      const bodyEnd = bodyStart + token.visibleText.length;
      const prefix = source.slice(token.from, bodyStart).replace(/[^\n]/g, "");
      const suffix = source.slice(bodyEnd, token.to).replace(/[^\n]/g, "");
      parts.push(prefix, token.visibleText, suffix);
    } else if (token.visibleText) {
      parts.push(token.visibleText);
    } else {
      parts.push(source.slice(token.from, token.to).replace(/[^\n]/g, ""));
    }
  }
  return parts.join("");
}

function sharedPrefixLength(a: string, b: string): number {
  let len = 0;
  while (len < a.length && a[len] === b[len]) {
    len++;
  }
  return len;
}

/**
 * Returns the source offset of the line where a rendered block reading
 * `renderedText` starts, skipping `occurrence` identical earlier blocks.
 * Falls back to the line with the longest shared prefix when rendered text
 * differs slightly from markdown (for example around math or footnotes).
 */
export function locateVisibleLine(
  source: string,
  renderedText: string,
  occurrence = 0,
): number {
  const target = normalizeMatchText(renderedText);
  if (!target) {
    return 0;
  }

  const visibleLines = visibleTextPreservingNewlines(source)
    .split("\n")
    .map((line) => normalizeMatchText(line.replace(LINE_MARKERS, "")));
  const sourceLines = source.split("\n");

  const exact: number[] = [];
  let closest = 0;
  let closestLen = 0;
  let offset = 0;

  for (let first = 0; first < sourceLines.length; first++) {
    let joined = visibleLines[first] ?? "";
    let last = first;
    while (
      joined &&
      joined.length < target.length &&
      last + 1 < visibleLines.length &&
      !NEW_BLOCK.test(sourceLines[last + 1])
    ) {
      joined += visibleLines[++last];
    }
    if (joined === target) {
      exact.push(offset);
    }
    const shared = sharedPrefixLength(joined, target);
    if (shared > closestLen) {
      closest = offset;
      closestLen = shared;
    }
    offset += sourceLines[first].length + 1;
  }

  if (exact.length > 0) {
    return exact[Math.min(Math.max(0, occurrence), exact.length - 1)];
  }
  return closest;
}

export interface LocatedRange {
  from: number;
  to: number;
}

export interface LocateRenderedOptions {
  /** Zero-based match index when the same rendered snippet appears more than once. */
  occurrence?: number;
  /** Minimum source offset to start searching from. */
  fromOffset?: number;
}

function appendMappedText(
  chars: string[],
  starts: number[],
  ends: number[],
  visible: string,
  sourceStart: number,
  sourceEnd: number,
  perChar: boolean,
): void {
  let i = 0;
  while (i < visible.length) {
    const cp = visible.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    const unitLen = ch.length;
    const norm = normalizeCodePoint(ch);
    const from = perChar ? sourceStart + i : sourceStart;
    const to = perChar ? sourceStart + i + unitLen : sourceEnd;
    for (let k = 0; k < norm.length; k++) {
      chars.push(norm[k]);
      starts.push(from);
      ends.push(to);
    }
    i += unitLen;
  }
}

function appendTextToken(
  chars: string[],
  starts: number[],
  ends: number[],
  token: MarkdownToken,
): void {
  const raw = token.visibleText;
  let lineOffset = 0;
  while (lineOffset < raw.length) {
    const nl = raw.indexOf("\n", lineOffset);
    const lineEnd = nl === -1 ? raw.length : nl + 1;
    const line = raw.slice(lineOffset, lineEnd);
    const atSourceLineStart = token.from + lineOffset === 0 || lineOffset > 0;
    const markerLen = atSourceLineStart
      ? (line.match(LINE_MARKERS)?.[0].length ?? 0)
      : 0;
    appendMappedText(
      chars,
      starts,
      ends,
      line.slice(markerLen),
      token.from + lineOffset + markerLen,
      token.from + lineEnd,
      true,
    );
    lineOffset = lineEnd;
  }
}

/**
 * Locates a rendered text snippet (such as a Reading View selection or visible
 * DOM phrase) back to its `[from, to]` character range in markdown `source`,
 * skipping unrendered syntax (frontmatter, comments, link URLs, math, embeds,
 * and block IDs).
 */
export function locateRenderedText(
  source: string,
  renderedText: string,
  options: LocateRenderedOptions = {},
): LocatedRange | null {
  const needle = normalizeMatchText(renderedText);
  if (!needle) {
    return null;
  }
  const fromOffset = options.fromOffset ?? 0;
  const occurrence = Math.max(0, options.occurrence ?? 0);

  const chars: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];

  for (const token of tokenizeMarkdown(source)) {
    if (token.to <= fromOffset) {
      continue;
    }
    if (token.kind === "text") {
      appendTextToken(chars, starts, ends, token);
    } else if (token.visibleText) {
      const perChar = token.visibleFrom !== undefined;
      appendMappedText(
        chars,
        starts,
        ends,
        token.visibleText,
        token.visibleFrom ?? token.from,
        token.to,
        perChar,
      );
    }
  }

  const haystack = chars.join("");
  let searchFrom = 0;
  let foundCount = 0;
  while (searchFrom <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, searchFrom);
    if (idx === -1) {
      return null;
    }
    const start = starts[idx];
    const end = ends[idx + needle.length - 1];
    if (start >= fromOffset) {
      if (foundCount === occurrence) {
        return { from: start, to: end };
      }
      foundCount++;
    }
    searchFrom = idx + 1;
  }
  return null;
}
