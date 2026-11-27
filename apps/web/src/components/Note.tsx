import type { ReactNode } from "react";

const INLINE = /\[([^\]]+)\]\(([^)\s]*)\)|\*\*(.+?)\*\*|\*(.+?)\*|(?<!\w)_(.+?)_(?!\w)/;
const SAFE_URL = /^(https?:\/\/|mailto:)\S+$/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

function isSafeUrl(url: string): boolean {
  return SAFE_URL.test(url) && !CONTROL_CHARS.test(url);
}

function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let key = 0;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) {
      out.push(rest);
      break;
    }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const [whole, linkText, url, bold, star, under] = m;
    if (linkText !== undefined) {
      if (isSafeUrl(url)) {
        out.push(
          <a key={key++} href={url} target="_blank" rel="noopener noreferrer">
            {renderInline(linkText)}
          </a>,
        );
      } else {
        out.push(whole);
      }
    } else if (bold !== undefined) {
      out.push(<strong key={key++}>{renderInline(bold)}</strong>);
    } else {
      out.push(<em key={key++}>{renderInline(star ?? under)}</em>);
    }
    rest = rest.slice(m.index + whole.length);
  }
  return out;
}

function renderBlocks(source: string): ReactNode[] {
  const blocks: ReactNode[] = [];
  let para: string[] = [];
  let items: string[] = [];

  const flush = () => {
    if (para.length) {
      blocks.push(
        <p key={blocks.length}>
          {para.flatMap((line, i) => (i === 0 ? renderInline(line) : [<br key={`br${i}`} />, ...renderInline(line)]))}
        </p>,
      );
      para = [];
    }
    if (items.length) {
      blocks.push(
        <ul key={blocks.length}>
          {items.map((item, i) => (
            <li key={i} data-testid="todo-note-item">{renderInline(item)}</li>
          ))}
        </ul>,
      );
      items = [];
    }
  };

  for (const line of source.split(/\r?\n/)) {
    const bullet = /^[-*] (.*)$/.exec(line);
    if (line.trim() === "") {
      flush();
    } else if (bullet) {
      if (para.length) flush();
      items.push(bullet[1]);
    } else {
      if (items.length) flush();
      para.push(line);
    }
  }
  flush();
  return blocks;
}

export function Note({ source }: { source: string }) {
  if (source.trim() === "") return null;
  return (
    <div
      data-testid="todo-note"
      className="min-w-0 space-y-2 break-words text-sm [&_a]:underline [&_pre]:overflow-x-auto [&_ul]:list-disc [&_ul]:pl-5"
    >
      {renderBlocks(source)}
    </div>
  );
}
