/** Words are runs of non-whitespace; leading, trailing and repeated whitespace (spaces, tabs, newlines) add none. */
export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

/** The count line under the word counter: "0 words", "1 word", "N words". */
export function wordCountLabel(count: number): string {
  return `${count} ${count === 1 ? "word" : "words"}`;
}
