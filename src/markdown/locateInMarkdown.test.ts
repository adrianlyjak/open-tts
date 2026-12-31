import { describe, expect, it } from "vitest";
import { locateRenderedText, locateVisibleLine } from "./locateInMarkdown";

function lineAt(source: string, offset: number): string {
  const end = source.indexOf("\n", offset);
  return source.slice(offset, end === -1 ? source.length : end);
}

describe("locateVisibleLine", () => {
  it.each([
    {
      name: "paragraph inside a callout",
      source: "> [!info] Title\n> First paragraph.\n>\n> Second paragraph.",
      rendered: "Second paragraph.",
      expectedLine: "> Second paragraph.",
    },
    {
      name: "wrapped multiline paragraph",
      source: "First.\n\nSecond line one\nsecond line two.",
      rendered: "Second line one second line two.",
      expectedLine: "Second line one",
    },
    {
      name: "task list item with checkbox",
      source: "- [x] Done item\n- [ ] Pending item",
      rendered: "Pending item",
      expectedLine: "- [ ] Pending item",
    },
    {
      name: "table row",
      source: "| A | B |\n| - | - |\n| C | D |",
      rendered: "CD",
      expectedLine: "| C | D |",
    },
    {
      name: "paragraph with inline math",
      source: "> First.\n>\n> So $x^2$ is even.",
      rendered: "So  is even.",
      expectedLine: "> So $x^2$ is even.",
    },
    {
      name: "paragraph starting with inline math",
      source: "> [!info] Title\n> First.\n>\n> $x^2$ is even.",
      rendered: " is even.",
      expectedLine: "> $x^2$ is even.",
    },
    {
      name: "line with aliased wikilink, markdown link, comment, and block id",
      source:
        "Intro.\n\nSee [[Target|pretty alias]] and [docs](https://example.com) %% hidden %% here. ^id-1",
      rendered: "See pretty alias and docs here.",
      expectedLine:
        "See [[Target|pretty alias]] and [docs](https://example.com) %% hidden %% here. ^id-1",
    },
  ])("locates $name", ({ source, rendered, expectedLine }) => {
    const offset = locateVisibleLine(source, rendered);
    expect(lineAt(source, offset)).toBe(expectedLine);
  });

  it("skips earlier identical lines using the occurrence index", () => {
    const source = "> Title\n> ![[Snippet]]\n>\n> Summary\n>\n> Summary";
    expect(locateVisibleLine(source, "Summary", 0)).toBe(
      source.indexOf("> Summary"),
    );
    expect(locateVisibleLine(source, "Summary", 1)).toBe(
      source.lastIndexOf("> Summary"),
    );
  });
});

describe("locateRenderedText", () => {
  it("maps a rendered selection across links, formatting, and comments back to source offsets", () => {
    const source =
      "---\ntitle: Hidden\n---\nIntro. Read **this [guide](https://example.com/a_(b))** %% skip %% carefully. ^b1";
    const range = locateRenderedText(source, "this guide carefully");
    expect(range).not.toBeNull();
    expect(source.slice(range!.from, range!.to)).toBe(
      "this [guide](https://example.com/a_(b))** %% skip %% carefully",
    );
  });

  it("maps partial selections inside code blocks, inline code, links, and Unicode text to exact source offsets", () => {
    const code = "```ts\nfirst line\nsecond line\n```";
    const codeRange = locateRenderedText(code, "second");
    expect(code.slice(codeRange!.from, codeRange!.to)).toBe("second");

    const inline =
      'Call `alpha beta` and [read docs](https://private.example "t") private';
    const inlineRange = locateRenderedText(inline, "beta");
    expect(inline.slice(inlineRange!.from, inlineRange!.to)).toBe("beta");
    const labelRange = locateRenderedText(inline, "docs");
    expect(inline.slice(labelRange!.from, labelRange!.to)).toBe("docs");
    const afterTitled = locateRenderedText(inline, "private");
    expect(afterTitled).toEqual({
      from: inline.lastIndexOf("private"),
      to: inline.length,
    });

    const unicode = "İstanbul next ΟΔΟΣ नमस्ते कला और काला";
    const nextRange = locateRenderedText(unicode, "next");
    expect(unicode.slice(nextRange!.from, nextRange!.to)).toBe("next");
    const greekRange = locateRenderedText(unicode, "οδος");
    expect(unicode.slice(greekRange!.from, greekRange!.to)).toBe("ΟΔΟΣ");
    const hindiRange = locateRenderedText(unicode, "नमस्ते");
    expect(unicode.slice(hindiRange!.from, hindiRange!.to)).toBe("नमस्ते");
    const vowelRange = locateRenderedText(unicode, "काला");
    expect(unicode.slice(vowelRange!.from, vowelRange!.to)).toBe("काला");

    const angled = '[notes](<Project Notes.md> "title") Project';
    const angledRange = locateRenderedText(angled, "Project");
    expect(angledRange).toEqual({
      from: angled.lastIndexOf("Project"),
      to: angled.length,
    });
  });

  it("supports occurrence index and fromOffset", () => {
    const source = "Alpha beta. Alpha beta. Alpha beta.";
    const second = locateRenderedText(source, "Alpha beta", { occurrence: 1 });
    expect(second).toEqual({ from: 12, to: 22 });

    const afterFirst = locateRenderedText(source, "Alpha beta", {
      fromOffset: 10,
    });
    expect(afterFirst).toEqual({ from: 12, to: 22 });
  });

  it("ignores text inside frontmatter, comments, link URLs, and block IDs", () => {
    const source =
      "---\nsecret: hidden\n---\nVisit [home](https://hidden.example) %% hidden %% ^hidden\nVisible hidden word.";
    const range = locateRenderedText(source, "hidden");
    expect(range).toEqual({
      from: source.lastIndexOf("hidden"),
      to: source.lastIndexOf("hidden") + "hidden".length,
    });
  });

  it("returns null for empty or unmatched text", () => {
    expect(locateRenderedText("Hello world.", "   ")).toBeNull();
    expect(locateRenderedText("Hello world.", "missing phrase")).toBeNull();
  });
});
