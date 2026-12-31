import { describe, it, expect } from "vitest";
import { buildTrack } from "./ActiveAudioText";
import { AudioTextChunk } from "./AudioTextChunk";
import { onMultiTextChanged } from "./onMultiTextChanged";
import { CommentHandling } from "./TTSPluginSettings";

function chunksOf(
  text: string,
  commentHandling?: CommentHandling,
  chunkType?: "sentence" | "paragraph",
): AudioTextChunk[] {
  return buildTrack(
    { text, filename: "note.md", start: 0, end: text.length },
    chunkType,
    commentHandling,
  ).chunks;
}

function spoken(chunks: AudioTextChunk[]): string[] {
  return chunks.map((chunk) => chunk.text.trim());
}

describe("buildTrack", () => {
  it("announces a comment once and reads its sentences separately", () => {
    const text =
      "First sentence here. %% The first comment sentence. The second comment sentence. %% Last sentence here.";
    expect(spoken(chunksOf(text))).toEqual([
      "First sentence here.",
      "comment: The first comment sentence.",
      "The second comment sentence.",
      "Last sentence here.",
    ]);
  });

  it("drops skipped comments while keeping later chunks at their positions", () => {
    const text =
      "First sentence here. %% Hidden sentence one. Hidden sentence two. %% Last sentence here.";
    const chunks = chunksOf(text, "skip");
    expect(spoken(chunks)).toEqual([
      "First sentence here.",
      "Last sentence here.",
    ]);
    expect(chunks[1].start).toEqual(text.indexOf(" Last"));
  });

  it("treats an unclosed comment as running to the end", () => {
    const text = "Visible sentence here. %% The rest is hidden.";
    expect(spoken(chunksOf(text, "skip"))).toEqual(["Visible sentence here."]);
  });

  it("announces a comment whose delimiters are on their own lines", () => {
    const text = "Before.\n\n%%\n\n# My heading\n\n%%\n\nAfter.";
    expect(spoken(chunksOf(text, "read", "paragraph"))).toEqual([
      "Before.",
      "comment: My heading",
      "After.",
    ]);
  });

  it("announces a comment that starts with an image at its first words", () => {
    const text = "Before.\n\n%%\n![[image.png]]\n\nHidden words.\n%%\n\nAfter.";
    expect(spoken(chunksOf(text, "read", "paragraph"))).toEqual([
      "Before.",
      "comment: Hidden words.",
      "After.",
    ]);
  });

  it("says nothing for comments without speakable text", () => {
    const text = "Before the comments. %%  %% %% ![[image.png]] %%";
    expect(spoken(chunksOf(text))).toEqual(["Before the comments."]);
  });

  it("keeps text after %% in code when skipping comments", () => {
    const text =
      "Write `%%` around a comment. Next sentence here.\n\n```sh\nfirst command here.\n%%bash runs here.\n```\nAfter the code block.";
    const all = chunksOf(text, "skip")
      .map((chunk) => chunk.rawText)
      .join("");
    expect(all).toEqual(text);
  });

  it("still announces a comment after its text is edited", () => {
    const text = "%% The first comment. %%";
    const chunks = chunksOf(text);
    onMultiTextChanged(
      [{ position: text.indexOf("first "), type: "remove", text: "first " }],
      chunks,
    );
    expect(spoken(chunks)).toEqual(["comment: The comment."]);

    onMultiTextChanged(
      [
        {
          position: chunks[0].rawText.indexOf("comment"),
          type: "add",
          text: "short ",
        },
      ],
      chunks,
    );
    expect(spoken(chunks)).toEqual(["comment: The short comment."]);
    expect(chunks[0].end - chunks[0].start).toBe(chunks[0].rawText.length);
  });

  it("keeps non-negative offsets when deleting across a comment", () => {
    const text = "%% Short. %% After.";
    const chunks = chunksOf(text);
    onMultiTextChanged([{ position: 0, type: "remove", text }], chunks);
    expect(chunks[0].end).toBeGreaterThanOrEqual(chunks[0].start);
  });
});
