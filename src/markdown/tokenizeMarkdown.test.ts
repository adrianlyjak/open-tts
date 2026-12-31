import { describe, expect, it } from "vitest";
import { tokenizeMarkdown } from "./tokenizeMarkdown";

function assertPartition(source: string) {
  const tokens = tokenizeMarkdown(source);
  let pos = 0;
  for (const token of tokens) {
    expect(token.from).toBe(pos);
    expect(token.to).toBeGreaterThan(token.from);
    pos = token.to;
  }
  expect(pos).toBe(source.length);
  return tokens;
}

describe("tokenizeMarkdown", () => {
  it("tokenizes YAML frontmatter only at start of document", () => {
    const src = '---\ntags: [draft]\nrelated: "![[Private]]"\n---\nBody text.';
    const tokens = assertPartition(src);
    expect(tokens.map((t) => [t.kind, src.slice(t.from, t.to)])).toEqual([
      ["frontmatter", '---\ntags: [draft]\nrelated: "![[Private]]"\n---\n'],
      ["text", "Body text."],
    ]);
    expect(tokens.filter((t) => t.kind === "embed")).toEqual([]);
  });

  it("leaves unclosed frontmatter and thematic breaks as plain text", () => {
    const unclosed = "---\ntitle: Draft\nBody.";
    expect(assertPartition(unclosed).map((t) => t.kind)).toEqual(["text"]);

    const hr = "Above.\n\n---\n\nBelow.";
    expect(assertPartition(hr).map((t) => t.kind)).toEqual(["text"]);
  });

  it("tokenizes fenced code blocks including quoted and list-indented fences", () => {
    const src = [
      "Intro.",
      "```ts",
      "const x = '![[Inside]] %% comment %%';",
      "```",
      "> ~~~",
      "> ![[InQuote]]",
      "> ~~~",
      "- ```",
      "  ![[InList]]",
      "  ```",
      "Outro.",
    ].join("\n");
    const tokens = assertPartition(src);
    expect(tokens.filter((t) => t.kind === "code-block")).toHaveLength(3);
    expect(tokens.filter((t) => t.kind === "embed")).toEqual([]);
    expect(tokens.filter((t) => t.kind === "comment")).toEqual([]);
  });

  it("does not treat a backtick fence with backticks in the info string as a code block", () => {
    const src = "```not a fence` %% real comment %%";
    const tokens = assertPartition(src);
    expect(tokens.filter((t) => t.kind === "code-block")).toEqual([]);
    expect(tokens.filter((t) => t.kind === "comment")).toHaveLength(1);
  });

  it("matches inline code spans without merging across comments or embeds", () => {
    const src = "Use `a` %% secret %% `b` and `![[NotEmbed]]` then ![[Real]].";
    const tokens = assertPartition(src);
    expect(
      tokens
        .filter((t) => t.kind !== "text")
        .map((t) => [t.kind, t.visibleText, t.target]),
    ).toEqual([
      ["inline-code", "a", undefined],
      ["comment", "", undefined],
      ["inline-code", "b", undefined],
      ["inline-code", "![[NotEmbed]]", undefined],
      ["embed", "", "Real"],
    ]);
  });

  it("handles multi-backtick spans, unmatched backticks, and paragraph boundaries", () => {
    const multi = "``code with ` tick`` and ![[Ok]]";
    expect(
      assertPartition(multi)
        .filter((t) => t.kind !== "text")
        .map((t) => [t.kind, t.visibleText]),
    ).toEqual([
      ["inline-code", "code with ` tick"],
      ["embed", ""],
    ]);

    const unmatched = "Lone ` tick\n\nStill `unmatched` and %% hidden %%";
    expect(
      assertPartition(unmatched)
        .filter((t) => t.kind !== "text")
        .map((t) => [t.kind, t.visibleText]),
    ).toEqual([
      ["inline-code", "unmatched"],
      ["comment", ""],
    ]);
  });

  it("tokenizes Obsidian and CriticMarkup comments including unclosed Obsidian comments", () => {
    const closed = "A %% one %% B {>> two <<} C";
    expect(
      assertPartition(closed)
        .filter((t) => t.kind === "comment")
        .map((t) => closed.slice(t.from, t.to)),
    ).toEqual(["%% one %%", "{>> two <<}"]);

    const unclosed = "Public %% hidden ![[Secret]] forever";
    const tokens = assertPartition(unclosed);
    expect(tokens.map((t) => t.kind)).toEqual(["text", "comment"]);
  });

  it("distinguishes LaTeX math from currency amounts including numeric expressions", () => {
    const src =
      "Costs $5 or $10, while $2+2$ and $x^2 + 1$ and $$\\sum_i x_i$$ are math.";
    const tokens = assertPartition(src);
    expect(
      tokens
        .filter((t) => t.kind === "math")
        .map((t) => src.slice(t.from, t.to)),
    ).toEqual(["$2+2$", "$x^2 + 1$", "$$\\sum_i x_i$$"]);
  });

  it("respects backslash escapes before embeds and comments", () => {
    const src = "\\![[NotEmbed]] and \\%% not comment";
    const tokens = assertPartition(src);
    expect(tokens.filter((t) => t.kind === "embed")).toEqual([]);
    expect(tokens.filter((t) => t.kind === "comment")).toEqual([]);
    expect(tokens.filter((t) => t.kind === "escape")).toHaveLength(2);
  });

  it("tokenizes embeds, images, wikilinks, titled markdown links with nested parens, and block ids", () => {
    const src =
      'See ![[Child#Details]], ![pic](a.png "alt"), [[Note|Alias]], [[Guide#Intro]], [[Guide#^blk]], [wiki](https://en.wikipedia.org/wiki/A_(B)), [docs](https://private.example "title"). ^key-1\nNext';
    const tokens = assertPartition(src);
    expect(
      tokens
        .filter((t) => t.kind !== "text")
        .map((t) => [t.kind, t.visibleText, t.target]),
    ).toEqual([
      ["embed", "", "Child#Details"],
      ["image", "", undefined],
      ["wikilink", "Alias", undefined],
      ["wikilink", "Guide, Intro", undefined],
      ["wikilink", "Guide", undefined],
      ["link", "wiki", undefined],
      ["link", "docs", undefined],
      ["block-id", "", undefined],
    ]);
  });

  it("finds a valid embed after an unclosed embed on a previous line", () => {
    const src = "![[unclosed\n![[Source]]";
    const tokens = assertPartition(src);
    expect(tokens.filter((t) => t.kind === "embed")).toEqual([
      { kind: "embed", from: 12, to: 23, visibleText: "", target: "Source" },
    ]);
  });
});
