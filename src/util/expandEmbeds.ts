import { removeFrontMatter } from "./cleanMarkdown";
import { findUnrendered, FRONTMATTER_PATTERN } from "./findUnrendered";

/** The markdown an embed shows, and the path of the note it's in */
export interface EmbeddedText {
  text: string;
  path: string;
}

/**
 * Reads what an embed link points to, or null when it can't be read aloud
 * (missing note, image, PDF, and so on). `sourcePath` is the note containing
 * the link when that is itself an embedded note, since links such as
 * `#heading` and relative paths are relative to it.
 */
export type EmbedLookup = (
  link: string,
  sourcePath?: string,
) => Promise<EmbeddedText | null>;

/** An embed in a text, with the text it should be read as */
export interface ResolvedEmbed {
  /** offset of the embed's `!` in the text */
  from: number;
  /** offset just after the embed's closing `]]` */
  to: number;
  /** the embedded markdown */
  text: string;
}

// Escaped characters match too, without a link, so that \![[text]] isn't an embed
const EMBED_PATTERN = /\\.|!\[\[([^[\]\n]+)\]\]/g;

/** The text's ![[embeds]], skipping frontmatter, code, and comments */
function embedMatches(
  text: string,
): { from: number; to: number; link: string }[] {
  const bodyStart = text.match(FRONTMATTER_PATTERN)?.[0].length ?? 0;
  const unrendered = findUnrendered(text);
  const matches: { from: number; to: number; link: string }[] = [];
  for (const match of text.slice(bodyStart).matchAll(EMBED_PATTERN)) {
    if (match[1] === undefined) {
      continue;
    }
    const from = bodyStart + match.index!;
    if (unrendered.some((range) => from >= range.from && from < range.to)) {
      continue;
    }
    matches.push({ from, to: from + match[0].length, link: match[1] });
  }
  return matches;
}

/** Identifies the note, heading, or block that a link was resolved to */
function targetKey(link: string, path: string): string {
  const [, subpath = ""] = link.split("|")[0].split(/#(.*)/);
  return `${path}#${subpath.trim().toLowerCase()}`;
}

/** Finds the ![[embeds]] in a text and resolves each through the lookup */
export async function expandEmbeds(
  text: string,
  lookup: EmbedLookup,
  sourcePath?: string,
): Promise<ResolvedEmbed[]> {
  const rootAncestors = sourcePath ? [targetKey("", sourcePath)] : [];
  const embeds: ResolvedEmbed[] = [];
  for (const { from, to, link } of embedMatches(text)) {
    const embedded = await lookup(link, sourcePath);
    if (!embedded) {
      continue;
    }
    const key = targetKey(link, embedded.path);
    if (rootAncestors.includes(key)) {
      continue;
    }
    embeds.push({
      from,
      to,
      text: await inlineEmbeds(
        embedded,
        lookup,
        new Set([...rootAncestors, key]),
      ),
    });
  }
  return embeds;
}

/**
 * Replaces each resolvable embed in an embedded text with its (recursively
 * expanded) text. `ancestors` holds the targets being expanded around this text,
 * so an embed that leads back to one of them is dropped instead of recursing
 * forever.
 */
async function inlineEmbeds(
  { text: rawText, path }: EmbeddedText,
  lookup: EmbedLookup,
  ancestors: Set<string>,
): Promise<string> {
  const text = removeFrontMatter(rawText).replace(/^\n/, "");
  let output = "";
  let lastIndex = 0;
  for (const { from, to, link } of embedMatches(text)) {
    output += text.slice(lastIndex, from);
    lastIndex = to;
    const embedded = await lookup(link, path);
    if (!embedded) {
      output += text.slice(from, to);
      continue;
    }
    const key = targetKey(link, embedded.path);
    if (!ancestors.has(key)) {
      output += await inlineEmbeds(
        embedded,
        lookup,
        new Set([...ancestors, key]),
      );
    }
  }
  return output + text.slice(lastIndex);
}
