import { describe, expect, it } from "vitest";
import { splitHighlights, splitWords } from "./highlight";

const hits = (text: string, terms: string[]) =>
  splitHighlights(text, terms).filter((part) => part.hit).map((part) => part.text);

describe("splitWords", () => {
  it("splits at everything that is not a letter or digit and lowers the case", () => {
    expect(splitWords("React-best_practices, Next.js 15!").map((word) => word.term)).toEqual([
      "react", "best", "practices", "next", "js", "15",
    ]);
  });

  it("gives offsets into the original text", () => {
    const text = "İki café";
    expect(splitWords(text).map(({ start, end }) => text.slice(start, end))).toEqual(["İki", "café"]);
  });
});

describe("splitHighlights", () => {
  it("marks whole words, whatever their case, and keeps the text complete", () => {
    const parts = splitHighlights("Use React, not reaction.", ["react"]);
    expect(parts).toEqual([
      { text: "Use ", hit: false },
      { text: "React", hit: true },
      { text: ", not reaction.", hit: false },
    ]);
  });

  it("marks several words and repeated words", () => {
    expect(hits("plan the plan for tests", ["plan", "tests"])).toEqual(["plan", "plan", "tests"]);
  });

  it("returns plain text without terms, and nothing for an empty text", () => {
    expect(splitHighlights("abc", [])).toEqual([{ text: "abc", hit: false }]);
    expect(splitHighlights("", ["abc"])).toEqual([]);
  });
});
