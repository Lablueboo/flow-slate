import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../Icons.js';
import './answer-details.css';

// Keep the chat syntax small. Unmatched markup, including HTML, stays inert text.
function inline(text: string) {
  const nodes: ReactNode[] = [];
  const tokens =
    /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|(?<!\w)_([^_\n]+)_(?!\w)|\[([^[\]\n]+)\]\((https?:\/\/[^\s)]+)\)/gi;
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    const [raw, code, strong, italic, emphasis, label, url] = match;
    const key = match.index;
    nodes.push(text.slice(offset, key));
    if (code) nodes.push(<code key={key}>{code}</code>);
    else if (strong) nodes.push(<strong key={key}>{strong}</strong>);
    else if (italic || emphasis) nodes.push(<em key={key}>{italic ?? emphasis}</em>);
    else if (url && URL.canParse(url)) {
      nodes.push(
        <a key={key} href={url} target="_blank" rel="noopener noreferrer">
          {label}
        </a>,
      );
    } else nodes.push(raw);
    offset = key + raw.length;
  }
  nodes.push(text.slice(offset));
  return nodes;
}

export function AnswerMarkdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.split(/\r\n?|\n/);
  const numbered = /^\d{1,9}[.)]\s+/;
  const bullet = /^[-+*]\s+/;
  for (let cursor = 0; cursor < lines.length; ) {
    const start = cursor;
    const line = (lines[cursor++] as string).trim();
    if (!line) continue;
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const list = numbered.test(line) ? numbered : bullet;
    if (line.startsWith('```')) {
      const body = cursor;
      while (cursor < lines.length && !/^`{3,}$/.test(lines[cursor]?.trim() ?? '')) cursor++;
      blocks.push(
        <pre key={start}>
          <code>{lines.slice(body, cursor).join('\n')}</code>
        </pre>,
      );
      cursor++;
    } else if (heading) {
      const Tag = heading[1] === '#' ? 'h3' : heading[1] === '##' ? 'h4' : 'h5';
      blocks.push(<Tag key={start}>{inline(heading[2] as string)}</Tag>);
    } else if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      blocks.push(<hr key={start} />);
    } else if (line.startsWith('>')) {
      blocks.push(<blockquote key={start}>{inline(line.slice(1).trimStart())}</blockquote>);
    } else if (list.test(line)) {
      const Tag = list === numbered ? 'ol' : 'ul';
      const items = [<li key={start}>{inline(line.replace(list, ''))}</li>];
      while (cursor < lines.length && list.test(lines[cursor]?.trim() ?? '')) {
        items.push(
          <li key={cursor}>{inline((lines[cursor] as string).trim().replace(list, ''))}</li>,
        );
        cursor++;
      }
      blocks.push(<Tag key={start}>{items}</Tag>);
    } else {
      blocks.push(<p key={start}>{inline(line)}</p>);
    }
  }
  return <div className="answer-markdown">{blocks}</div>;
}

export function AnswerDetails({
  summary,
  messageMarkdown,
}: {
  summary?: string | undefined;
  messageMarkdown?: string | undefined;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  if (!summary && !messageMarkdown) return null;
  return (
    <details className="answer-details" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
        <Icon name="chat" />
        {t('editor.reviewExplanation')}
      </summary>
      {expanded && (
        <div className="answer-content">
          {summary && summary.trim() !== messageMarkdown?.trim() && <p>{summary}</p>}
          {messageMarkdown && <AnswerMarkdown text={messageMarkdown} />}
        </div>
      )}
    </details>
  );
}
