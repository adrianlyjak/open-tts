export interface UnrenderedRange {
  kind: "code" | "comment";
  from: number;
  to: number;
}

export const FRONTMATTER_PATTERN =
  /^---[ \t]*\r?\n[\s\S]*?\n---[ \t]*(?:\r?\n|$)/;

// In one left-to-right pass, so that whichever starts first wins:
//   1. escaped characters and link targets, where nothing below can start
//   2. a fenced block, to its closing fence or the end of the text
//   3. an inline code span, within its paragraph
//   4. backticks without a partner
//   5. an obsidian %% comment %%, where an unclosed one runs to the end
const UNRENDERED_PATTERN =
  /\\.|\]\((?:[^()\s]|\([^()\s]*\))*|(^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(`{3,}(?=[^`\n]*$)|~{3,}).*(?:[\r\n][\s\S]*?(?:^[ \t>]*\2[`~]*[ \t]*$|(?![\s\S]))|(?![\s\S])))|((`+)(?!\n[ \t]*\r?\n)[^`](?:(?:(?!\n[ \t]*\r?\n)[\s\S])*?[^`])??\4(?!`))|`+|(%%[\s\S]*?(?:%%|(?![\s\S])))/gm;

/** Finds the code and %% comments %% in a markdown text, in order */
export function findUnrendered(text: string): UnrenderedRange[] {
  const ranges: UnrenderedRange[] = [];
  const bodyStart = text.match(FRONTMATTER_PATTERN)?.[0].length ?? 0;
  for (const match of text.slice(bodyStart).matchAll(UNRENDERED_PATTERN)) {
    const [whole, fence, , span, , comment] = match;
    if (fence || span || comment) {
      ranges.push({
        kind: comment ? "comment" : "code",
        from: bodyStart + match.index!,
        to: bodyStart + match.index! + whole.length,
      });
    }
  }
  return ranges;
}
