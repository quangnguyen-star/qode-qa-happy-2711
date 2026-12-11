import { describe, expect, it } from "vitest";
import { countWords, wordCountLabel } from "./wordCount";

describe("countWords", () => {
  it("counts nothing for empty or whitespace-only text", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   ")).toBe(0);
    expect(countWords(" \n\t \n ")).toBe(0);
  });
  it("counts a single word", () => {
    expect(countWords("hello")).toBe(1);
  });
  it("counts many words", () => {
    expect(countWords("hello big world")).toBe(3);
  });
  it("ignores leading, trailing and repeated whitespace", () => {
    expect(countWords("  hello   big  world  ")).toBe(3);
    expect(countWords("hello\n\nbig\tworld\n")).toBe(3);
    expect(countWords("\n\nhello")).toBe(1);
  });
  it("treats punctuation as part of a word", () => {
    expect(countWords("well, hello - there!")).toBe(4);
  });
});

describe("wordCountLabel", () => {
  it("reads 0 words, 1 word and N words", () => {
    expect(wordCountLabel(0)).toBe("0 words");
    expect(wordCountLabel(1)).toBe("1 word");
    expect(wordCountLabel(2)).toBe("2 words");
    expect(wordCountLabel(3)).toBe("3 words");
  });
});
