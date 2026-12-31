export type MarkdownTokenKind =
  | "frontmatter"
  | "code-block"
  | "inline-code"
  | "comment"
  | "math"
  | "embed"
  | "image"
  | "wikilink"
  | "link"
  | "block-id"
  | "escape"
  | "text";

export interface MarkdownToken {
  kind: MarkdownTokenKind;
  /** Start offset in the source string (inclusive). */
  from: number;
  /** End offset in the source string (exclusive). */
  to: number;
  /** Text displayed to a reader for this token, or "" when unrendered. */
  visibleText: string;
  /** Raw link target inside `![[target]]` for `embed` tokens. */
  target?: string;
}

function lineEndOf(text: string, from: number): number {
  const nl = text.indexOf("\n", from);
  return nl === -1 ? text.length : nl;
}

function matchFrontmatter(text: string): number {
  const firstEnd = lineEndOf(text, 0);
  if (firstEnd === text.length) {
    return -1;
  }
  const firstLine = text.slice(0, firstEnd).replace(/\r$/, "");
  if (!/^---[ \t]*$/.test(firstLine)) {
    return -1;
  }
  let pos = firstEnd + 1;
  while (pos <= text.length) {
    const end = lineEndOf(text, pos);
    const line = text.slice(pos, end).replace(/\r$/, "");
    if (/^---[ \t]*$/.test(line)) {
      return end < text.length ? end + 1 : end;
    }
    if (end === text.length) {
      break;
    }
    pos = end + 1;
  }
  return -1;
}

function matchFencedCode(
  text: string,
  lineStart: number,
): { to: number; visibleText: string } | null {
  const firstEnd = lineEndOf(text, lineStart);
  const firstLine = text.slice(lineStart, firstEnd).replace(/\r$/, "");
  const open = firstLine.match(
    /^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(`{3,}|~{3,})(.*)$/,
  );
  if (!open) {
    return null;
  }
  const fence = open[1];
  const fenceChar = fence[0];
  const info = open[2];
  // CommonMark: backtick fence info strings cannot contain backticks
  if (fenceChar === "`" && info.includes("`")) {
    return null;
  }

  const bodyLines: string[] = [];
  let pos = firstEnd < text.length ? firstEnd + 1 : text.length;
  while (pos < text.length) {
    const end = lineEndOf(text, pos);
    const rawLine = text.slice(pos, end);
    const line = rawLine.replace(/\r$/, "");
    const closeMatch = line.match(/^[ \t>]*(`{3,}|~{3,})[ \t]*$/);
    if (
      closeMatch &&
      closeMatch[1][0] === fenceChar &&
      closeMatch[1].length >= fence.length
    ) {
      return { to: end, visibleText: bodyLines.join("\n") };
    }
    bodyLines.push(line);
    pos = end < text.length ? end + 1 : text.length;
  }
  return { to: text.length, visibleText: bodyLines.join("\n") };
}

function matchInlineCode(
  text: string,
  from: number,
): { to: number; visibleText: string } | null {
  let tickEnd = from;
  while (tickEnd < text.length && text[tickEnd] === "`") {
    tickEnd++;
  }
  const ticks = tickEnd - from;
  let pos = tickEnd;
  while (pos < text.length) {
    if (text[pos] === "\n") {
      // Obsidian bounds inline code spans to a single paragraph (no blank line)
      let look = pos + 1;
      while (
        look < text.length &&
        (text[look] === " " || text[look] === "\t")
      ) {
        look++;
      }
      if (text[look] === "\r") {
        look++;
      }
      if (text[look] === "\n") {
        return null;
      }
      pos++;
      continue;
    }
    if (text[pos] === "`") {
      let runEnd = pos;
      while (runEnd < text.length && text[runEnd] === "`") {
        runEnd++;
      }
      if (runEnd - pos === ticks) {
        const inner = text.slice(tickEnd, pos);
        if (inner.length > 0) {
          return { to: runEnd, visibleText: inner };
        }
        return null;
      }
      pos = runEnd;
      continue;
    }
    pos++;
  }
  return null;
}

function matchMath(text: string, from: number): number {
  if (text[from + 1] === "$") {
    const close = text.indexOf("$$", from + 2);
    return close === -1 ? -1 : close + 2;
  }
  const endOfLine = lineEndOf(text, from);
  let pos = from + 1;
  while (pos < endOfLine) {
    if (text[pos] === "\\" && pos + 1 < endOfLine) {
      pos += 2;
      continue;
    }
    if (text[pos] === "$") {
      const inner = text.slice(from + 1, pos);
      if (
        inner.length > 0 &&
        (/[\\{}^_]/.test(inner) || !/^\d/.test(inner.trim()))
      ) {
        return pos + 1;
      }
      return -1;
    }
    pos++;
  }
  return -1;
}

function matchParenTarget(text: string, openParen: number): number {
  if (text[openParen] !== "(") {
    return -1;
  }
  const endOfLine = lineEndOf(text, openParen);
  let depth = 1;
  let pos = openParen + 1;
  while (pos < endOfLine) {
    const ch = text[pos];
    if (ch === "\\" && pos + 1 < endOfLine) {
      pos += 2;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\r") {
      return -1;
    }
    if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      depth--;
      if (depth === 0) {
        return pos + 1;
      }
    }
    pos++;
  }
  return -1;
}

function matchSquareBracketEnd(text: string, openBracket: number): number {
  const endOfLine = lineEndOf(text, openBracket);
  let pos = openBracket + 1;
  while (pos < endOfLine) {
    if (text[pos] === "\\" && pos + 1 < endOfLine) {
      pos += 2;
      continue;
    }
    if (text[pos] === "[") {
      return -1;
    }
    if (text[pos] === "]") {
      return pos;
    }
    pos++;
  }
  return -1;
}

function matchWikiClose(text: string, contentStart: number): number {
  const endOfLine = lineEndOf(text, contentStart);
  let pos = contentStart;
  while (pos < endOfLine) {
    const ch = text[pos];
    if (ch === "[") {
      return -1;
    }
    if (ch === "]") {
      return text[pos + 1] === "]" && pos > contentStart ? pos : -1;
    }
    pos++;
  }
  return -1;
}

function matchBlockId(text: string, from: number): number {
  const prev = from > 0 ? text[from - 1] : "\n";
  if (prev !== "\n" && prev !== " " && prev !== "\t") {
    return -1;
  }
  let pos = from + 1;
  while (pos < text.length && /[A-Za-z0-9-]/.test(text[pos])) {
    pos++;
  }
  if (pos === from + 1) {
    return -1;
  }
  let tail = pos;
  while (tail < text.length && (text[tail] === " " || text[tail] === "\t")) {
    tail++;
  }
  if (
    tail === text.length ||
    text[tail] === "\n" ||
    (text[tail] === "\r" && text[tail + 1] === "\n")
  ) {
    return pos;
  }
  return -1;
}

function wikilinkVisibleText(inner: string): string {
  const pipe = inner.indexOf("|");
  if (pipe !== -1) {
    return inner.slice(pipe + 1);
  }
  return inner
    .replace(/#\^.*$/, "")
    .replace(/^#/, "")
    .replace("#", ", ");
}

/**
 * Single-pass, zero-dependency markdown scanner emitting contiguous, exact-offset
 * tokens covering `[0, text.length]`. Higher-level features (embed discovery,
 * rendered-text source matching, and configurable speak/skip cleaning) build on
 * this token stream instead of maintaining separate markdown regexes.
 */
export function tokenizeMarkdown(text: string): MarkdownToken[] {
  const tokens: MarkdownToken[] = [];
  let textStart = 0;

  const flushText = (until: number): void => {
    if (until > textStart) {
      tokens.push({
        kind: "text",
        from: textStart,
        to: until,
        visibleText: text.slice(textStart, until),
      });
    }
  };

  const pushToken = (token: MarkdownToken): void => {
    flushText(token.from);
    tokens.push(token);
    textStart = token.to;
  };

  let i = 0;
  const frontmatterEnd = matchFrontmatter(text);
  if (frontmatterEnd > 0) {
    pushToken({
      kind: "frontmatter",
      from: 0,
      to: frontmatterEnd,
      visibleText: "",
    });
    i = frontmatterEnd;
  }

  while (i < text.length) {
    const atLineStart = i === 0 || text[i - 1] === "\n";
    if (atLineStart) {
      const fence = matchFencedCode(text, i);
      if (fence) {
        pushToken({
          kind: "code-block",
          from: i,
          to: fence.to,
          visibleText: fence.visibleText,
        });
        i = fence.to;
        continue;
      }
    }

    const ch = text[i];

    // Escaped character
    if (
      ch === "\\" &&
      i + 1 < text.length &&
      text[i + 1] !== "\n" &&
      text[i + 1] !== "\r"
    ) {
      pushToken({
        kind: "escape",
        from: i,
        to: i + 2,
        visibleText: text[i + 1],
      });
      i += 2;
      continue;
    }

    // Obsidian %% comment %% (unclosed runs to EOF)
    if (ch === "%" && text[i + 1] === "%") {
      const close = text.indexOf("%%", i + 2);
      const to = close === -1 ? text.length : close + 2;
      pushToken({ kind: "comment", from: i, to, visibleText: "" });
      i = to;
      continue;
    }

    // CriticMarkup {>> comment <<}
    if (ch === "{" && text.startsWith("{>>", i)) {
      const close = text.indexOf("<<}", i + 3);
      if (close !== -1) {
        const to = close + 3;
        pushToken({ kind: "comment", from: i, to, visibleText: "" });
        i = to;
        continue;
      }
    }

    // Inline code span
    if (ch === "`") {
      const span = matchInlineCode(text, i);
      if (span) {
        pushToken({
          kind: "inline-code",
          from: i,
          to: span.to,
          visibleText: span.visibleText,
        });
        i = span.to;
        continue;
      }
      // Unmatched backtick run stays plain text so later spans still match
      while (i < text.length && text[i] === "`") {
        i++;
      }
      continue;
    }

    // Display ($$...$$) or inline ($...$) math
    if (ch === "$") {
      const mathEnd = matchMath(text, i);
      if (mathEnd !== -1) {
        pushToken({ kind: "math", from: i, to: mathEnd, visibleText: "" });
        i = mathEnd;
        continue;
      }
    }

    // Embed ![[target]] or markdown image ![alt](url)
    if (ch === "!") {
      if (text[i + 1] === "[" && text[i + 2] === "[") {
        const close = matchWikiClose(text, i + 3);
        if (close !== -1) {
          pushToken({
            kind: "embed",
            from: i,
            to: close + 2,
            visibleText: "",
            target: text.slice(i + 3, close),
          });
          i = close + 2;
          continue;
        }
      } else if (text[i + 1] === "[") {
        const labelEnd = matchSquareBracketEnd(text, i + 1);
        if (labelEnd !== -1 && text[labelEnd + 1] === "(") {
          const parenEnd = matchParenTarget(text, labelEnd + 1);
          if (parenEnd !== -1) {
            pushToken({
              kind: "image",
              from: i,
              to: parenEnd,
              visibleText: "",
            });
            i = parenEnd;
            continue;
          }
        }
      }
    }

    // Wikilink [[target|alias]] or inline link [label](url)
    if (ch === "[") {
      if (text[i + 1] === "[") {
        const close = matchWikiClose(text, i + 2);
        if (close !== -1) {
          const inner = text.slice(i + 2, close);
          pushToken({
            kind: "wikilink",
            from: i,
            to: close + 2,
            visibleText: wikilinkVisibleText(inner),
          });
          i = close + 2;
          continue;
        }
      } else {
        const labelEnd = matchSquareBracketEnd(text, i);
        if (labelEnd !== -1 && text[labelEnd + 1] === "(") {
          const parenEnd = matchParenTarget(text, labelEnd + 1);
          if (parenEnd !== -1) {
            pushToken({
              kind: "link",
              from: i,
              to: parenEnd,
              visibleText: text.slice(i + 1, labelEnd),
            });
            i = parenEnd;
            continue;
          }
        }
      }
    }

    // Obsidian block id (^block-id at end of line)
    if (ch === "^") {
      const idEnd = matchBlockId(text, i);
      if (idEnd !== -1) {
        pushToken({ kind: "block-id", from: i, to: idEnd, visibleText: "" });
        i = idEnd;
        continue;
      }
    }

    i++;
  }

  flushText(text.length);
  return tokens;
}
