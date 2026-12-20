import type { SourceSpan } from './analysis.js';

function quotedEnd(text: string, start: number) {
  let index = start + 1;
  while (index < text.length) {
    if (text[index] !== "'") index++;
    else if (text[index + 1] === "'") index += 2;
    else return { end: index + 1, closed: true };
  }
  return { end: text.length, closed: false };
}
export function expressionRanges(value: string) {
  if (value.startsWith('@') && !value.startsWith('@@') && !value.startsWith('@{'))
    return { ranges: [[1, value.length]] as [number, number][], uncertain: false };
  const ranges: [number, number][] = [];
  let uncertain = false;
  for (let index = 0; index < value.length; index++) {
    if (value[index] !== '@') continue;
    if (value[index + 1] === '@') {
      index++;
      continue;
    }
    if (value[index + 1] !== '{') continue;
    const start = index + 2;
    index = start;
    while (index < value.length && value[index] !== '}')
      index = value[index] === "'" ? quotedEnd(value, index).end : index + 1;
    if (index < value.length) ranges.push([start, index]);
    else uncertain = true;
  }
  return { ranges, uncertain };
}
// Only static literal names in real expression regions are assertions. Dynamic
// or uncertain variable calls suppress unused-variable advice, not other checks.
export function expressionReferences(text: string, span: SourceSpan) {
  const raw = text.slice(span.start, span.end);
  const value: unknown = JSON.parse(raw);
  const references: { functionName: string; name: string; span: SourceSpan }[] = [];
  if (typeof value !== 'string') return { references, uncertainVariables: false };
  const offsets: number[] = [];
  for (let index = 1; index < raw.length - 1; ) {
    offsets.push(span.start + index);
    index += raw[index] === '\\' ? (raw[index + 1] === 'u' ? 6 : 2) : 1;
  }
  offsets.push(span.end - 1);
  const regions = expressionRanges(value);
  let uncertainVariables = regions.uncertain;
  for (const [start, end] of regions.ranges) {
    for (let index = start; index < end; ) {
      if (value[index] === "'") {
        const quoted = quotedEnd(value, index);
        if (!quoted.closed) uncertainVariables = true;
        index = quoted.end;
        continue;
      }
      const identifier = /^[a-z_][a-z0-9_]*/i.exec(value.slice(index, end));
      if (!identifier) {
        index++;
        continue;
      }
      const match = /^(body|outputs|actions|variables)\s*\(\s*'([^'\\]+)'\s*\)/i.exec(
        value.slice(index, end),
      );
      if (match) {
        references.push({
          functionName: (match[1] as string).toLowerCase(),
          name: match[2] as string,
          span: {
            start: offsets[index] as number,
            end: offsets[index + match[0].length] as number,
          },
        });
        index += match[0].length;
      } else {
        if (/^variables\s*\(/i.test(value.slice(index, end))) uncertainVariables = true;
        index += identifier[0].length;
      }
    }
  }
  return { references, uncertainVariables };
}
