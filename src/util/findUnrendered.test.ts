import { describe, it, expect } from "vitest";
import { findUnrendered } from "./findUnrendered";

describe("findUnrendered", () => {
  it.each([
    ["a comment", "a %% b %% c", ["comment:%% b %%"]],
    ["an unclosed comment", "a %% b\n\nc", ["comment:%% b\n\nc"]],
    ["inline code", "a `%%` b", ["code:`%%`"]],
    ["double-backtick code", "a `` `x` `` b", ["code:`` `x` ``"]],
    ["unpaired backticks", "a ` b %% c %%", ["comment:%% c %%"]],
    ["a link target", "[a](https://x.com/%%) b", []],
    ["a link with parentheses", "[a](https://x.com/b_(c)/%%) d", []],
    ["an escaped comment", "a \\%% b `%%`", ["code:`%%`"]],
    ["escaped backticks", "\\` %% a %% \\`", ["comment:%% a %%"]],
    ["backticks in two paragraphs", "`\n\n%% a %%\n`", ["comment:%% a %%"]],
    ["frontmatter", '---\na: "%%"\n---\n%% b %%', ["comment:%% b %%"]],
    ["a fence", "```sh\n%%\n```\nb", ["code:```sh\n%%\n```"]],
    ["a CRLF fence", "```\r\n%%\r\n```\r\nb", ["code:```\r\n%%\r\n```"]],
    ["an unclosed fence", "~~~\n%%\nb", ["code:~~~\n%%\nb"]],
    [
      "an indented fence",
      "- a\n  ```\n  %%\n  ```\nb",
      ["code:  ```\n  %%\n  ```"],
    ],
    [
      "a longer fence",
      "````\n```\n%%\n```\n````\nb",
      ["code:````\n```\n%%\n```\n````"],
    ],
    [
      "one-line triple backticks",
      "```a```\nb %% c %%",
      ["code:```a```", "comment:%% c %%"],
    ],
    ["code inside a comment", "%% `a` %% b", ["comment:%% `a` %%"]],
    [
      "a comment between two one-character inline code spans",
      "`a` %% secret %% `b`",
      ["code:`a`", "comment:%% secret %%", "code:`b`"],
    ],
  ])("finds %s", (_, text, expected) => {
    expect(
      findUnrendered(text).map(
        ({ kind, from, to }) => `${kind}:${text.slice(from, to)}`,
      ),
    ).toEqual(expected);
  });
});
