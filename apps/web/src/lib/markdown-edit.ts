// Text edits behind the description toolbar. Each takes the text and the selection and returns the new text and
// the selection to restore, so the textarea stays plain Markdown: the form Note renders, and the one Claude reads
// and writes over MCP.

export interface TextEdit {
  value: string;
  start: number;
  end: number;
}

// Wraps the selection in `mark` (** for bold, _ for italic), or unwraps it when it is already wrapped.
// With nothing selected it inserts `fallback` between the marks and selects it, ready to be typed over.
export function toggleWrap(value: string, start: number, end: number, mark: string, fallback: string): TextEdit {
  const n = mark.length;
  if (value.slice(start - n, start) === mark && value.slice(end, end + n) === mark) {
    return { value: value.slice(0, start - n) + value.slice(start, end) + value.slice(end + n), start: start - n, end: end - n };
  }
  const selected = value.slice(start, end);
  if (selected.length > 2 * n && selected.startsWith(mark) && selected.endsWith(mark)) {
    const inner = selected.slice(n, -n);
    return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length };
  }
  const text = selected || fallback;
  return {
    value: value.slice(0, start) + mark + text + mark + value.slice(end),
    start: start + n,
    end: start + n + text.length,
  };
}

const URL_PLACEHOLDER = "https://";

// Turns the selection into [text](https://) and selects the address, so typing or pasting replaces it.
export function insertLink(value: string, start: number, end: number): TextEdit {
  const text = value.slice(start, end) || "link";
  const link = `[${text}](${URL_PLACEHOLDER})`;
  const urlStart = start + text.length + 3;
  return { value: value.slice(0, start) + link + value.slice(end), start: urlStart, end: urlStart + URL_PLACEHOLDER.length };
}

const BULLET = /^[-*] /;

// Adds "- " to every non-blank line the selection touches, or removes it when they all have it already.
export function toggleList(value: string, start: number, end: number): TextEdit {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const newline = value.indexOf("\n", end);
  const to = newline === -1 ? value.length : newline;
  const lines = value.slice(from, to).split("\n");
  const filled = lines.filter((l) => l.trim() !== "");
  const allBulleted = filled.length > 0 && filled.every((l) => BULLET.test(l));
  const next = lines
    .map((l) => (l.trim() === "" && lines.length > 1 ? l : allBulleted ? l.replace(BULLET, "") : `- ${l}`))
    .join("\n");
  const caretAtEnd = lines.length === 1 && start === end;
  return {
    value: value.slice(0, from) + next + value.slice(to),
    start: caretAtEnd ? from + next.length : from,
    end: from + next.length,
  };
}

// Enter inside a bullet continues the list; Enter on an empty bullet ends it. Null when Enter should act normally.
export function continueList(value: string, start: number, end: number): TextEdit | null {
  if (start !== end) return null;
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const line = value.slice(from, start);
  const bullet = /^([-*]) /.exec(line);
  if (!bullet) return null;
  if (line.trim() === bullet[1]) {
    return { value: value.slice(0, from) + value.slice(start), start: from, end: from };
  }
  const insert = `\n${bullet[1]} `;
  return { value: value.slice(0, start) + insert + value.slice(end), start: start + insert.length, end: start + insert.length };
}
