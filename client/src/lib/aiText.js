const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,3})[.)]\s+(.*)$/;

export const inlineRuns = (text) =>
  text
    .split(/(\*\*[^*\n]+?\*\*)/)
    .filter(Boolean)
    .map((part) =>
      /^\*\*[^*\n]+\*\*$/.test(part)
        ? { text: part.slice(2, -2), bold: true }
        : { text: part, bold: false },
    );

const lineKind = (line) => {
  if (BULLET.test(line)) return 'ul';
  if (NUMBERED.test(line)) return 'ol';
  return line.trim() ? 'p' : 'blank';
};

// Paragraphs, "- " / "1. " lists and **bold**; everything else stays plain text.
export const parseAiText = (text) => {
  const blocks = [];
  let current = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const kind = lineKind(line);
    if (kind === 'blank') {
      current = null;
      continue;
    }
    if (!current || current.type !== kind) {
      current =
        kind === 'p'
          ? { type: 'p', lines: [] }
          : {
              type: kind,
              items: [],
              ...(kind === 'ol' && { start: Number(line.match(NUMBERED)[1]) }),
            };
      blocks.push(current);
    }
    if (kind === 'p') current.lines.push(inlineRuns(line.trim()));
    else if (kind === 'ul') current.items.push(inlineRuns(line.match(BULLET)[1]));
    else current.items.push(inlineRuns(line.match(NUMBERED)[2]));
  }
  return blocks;
};
