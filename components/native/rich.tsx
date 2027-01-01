import type { ReactNode } from "react";

// Minimal rich-text renderer for approved copy: body strings carry
// [text](href) links and occasional **emphasis**. Everything else stays
// plain — this never invents structure the copy does not have.

export function inlineRich(text: string, keyPrefix = ""): ReactNode {
  const nodes: ReactNode[] = [];
  // Links first: [label](href)
  const linkRe = /\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = linkRe.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    nodes.push(
      <a key={`${keyPrefix}l${i}`} href={match[2]}>
        {match[1]}
      </a>,
    );
    last = match.index + match[0].length;
    i += 1;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** A body string becomes the paragraphs the copy's blank lines define. */
export function paragraphsOf(text: string, keyPrefix = ""): ReactNode[] {
  return String(text ?? "")
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => (
      <p key={`${keyPrefix}p${index}`}>{inlineRich(part.trim(), `${keyPrefix}p${index}-`)}</p>
    ));
}

/** One body string, already split into paragraphs — drop-in for leads. */
export function rich(text: string): ReactNode {
  return paragraphsOf(text);
}
