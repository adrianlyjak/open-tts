import { describe, it, expect } from "vitest";
import { EmbedLookup, expandEmbeds } from "./expandEmbeds";

function lookupFrom(notes: Record<string, string>): EmbedLookup {
  return async (link) =>
    link in notes ? { text: notes[link], path: `${link}.md` } : null;
}

describe("expandEmbeds", () => {
  it("resolves an embed to the embedded note's text at the embed's position", async () => {
    const text = "Intro ![[Source]] outro";
    const embeds = await expandEmbeds(text, lookupFrom({ Source: "Hello." }));
    expect(embeds).toEqual([{ from: 6, to: 17, text: "Hello." }]);
  });

  it("expands embeds inside embedded notes in place", async () => {
    const embeds = await expandEmbeds(
      "![[Outer]]",
      lookupFrom({
        Outer: "Outer starts. ![[Inner]] Outer ends.",
        Inner: "Inner.",
      }),
    );
    expect(embeds.map((embed) => embed.text)).toEqual([
      "Outer starts. Inner. Outer ends.",
    ]);
  });

  it("reads each note in an embed cycle only once", async () => {
    const embeds = await expandEmbeds(
      "![[Cycle A]]",
      lookupFrom({
        "Cycle A": "This is A. ![[Cycle B]]",
        "Cycle B": "This is B. ![[Cycle A]]",
      }),
    );
    expect(embeds.map((embed) => embed.text)).toEqual([
      "This is A. This is B. ",
    ]);
  });

  it("recognizes a cycle through links written differently", async () => {
    const embeds = await expandEmbeds("![[Cycle A]]", async () => ({
      text: "This is A. ![[cycle a.md|again]]",
      path: "Cycle A.md",
    }));
    expect(embeds.map((embed) => embed.text)).toEqual(["This is A. "]);
  });

  it("resolves links in an embedded note from that note", async () => {
    const embeds = await expandEmbeds(
      "![[Source]]",
      async (link, sourcePath) =>
        link === "#Details"
          ? { text: `details of ${sourcePath}`, path: "Source.md" }
          : { text: "Hello, ![[#Details]]", path: "Source.md" },
    );
    expect(embeds.map((embed) => embed.text)).toEqual([
      "Hello, details of Source.md",
    ]);
  });

  it("leaves escaped embeds untouched", async () => {
    const embeds = await expandEmbeds(
      "\\![[Source]]",
      lookupFrom({ Source: "Hello." }),
    );
    expect(embeds).toEqual([]);
  });

  it("leaves embeds that can't be read as they are", async () => {
    const embeds = await expandEmbeds(
      "![[image.png]] ![[Source]]",
      lookupFrom({ Source: "Hello ![[image.png]]" }),
    );
    expect(embeds.map((embed) => embed.text)).toEqual(["Hello ![[image.png]]"]);
  });

  it("finds an embed after an unclosed one", async () => {
    const embeds = await expandEmbeds(
      "![[unclosed\n![[Source]]",
      lookupFrom({ Source: "Hello." }),
    );
    expect(embeds.map((embed) => embed.text)).toEqual(["Hello."]);
  });

  it("leaves embeds inside comments untouched, as obsidian doesn't render them", async () => {
    const text = "Before %% ![[Source]] %% after";
    const embeds = await expandEmbeds(text, lookupFrom({ Source: "Hello." }));
    expect(embeds).toEqual([]);
  });

  it("leaves embeds inside code untouched", async () => {
    const text = "```\n![[Source]]\n```\nand `a` and `![[Source]]` inline";
    const embeds = await expandEmbeds(text, lookupFrom({ Source: "Hello." }));
    expect(embeds).toEqual([]);
  });

  it("ignores embeds inside YAML frontmatter", async () => {
    const text = '---\nrelated: "![[Private]]"\n---\nPublic prose.';
    const embeds = await expandEmbeds(text, lookupFrom({ Private: "Secret." }));
    expect(embeds).toEqual([]);
  });

  it("strips YAML frontmatter from embedded notes", async () => {
    const embeds = await expandEmbeds(
      "Intro. ![[Child]]",
      lookupFrom({
        Child: "---\ntags: [draft]\n---\nBody text.",
      }),
    );
    expect(embeds.map((embed) => embed.text)).toEqual(["Body text."]);
  });

  it("does not repeat the root note when an embedded note embeds it back", async () => {
    const embeds = await expandEmbeds(
      "Root text. ![[Child]]",
      lookupFrom({
        Root: "Root text. ![[Child]]",
        Child: "Child text. ![[Root]]",
      }),
      "Root.md",
    );
    expect(embeds.map((embed) => embed.text)).toEqual(["Child text. "]);
  });
});
