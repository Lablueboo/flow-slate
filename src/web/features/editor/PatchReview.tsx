import { Button } from '@fluentui/react-components';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PatchReviewChange } from '../../../core/patch-review.js';
import { Icon } from '../../Icons.js';
import { AnswerDetails } from './AnswerDetails.js';

export function PatchReview({
  changes,
  summary,
  messageMarkdown,
  onApply,
  onCancel,
}: {
  changes: readonly PatchReviewChange[] | null;
  summary?: string | undefined;
  messageMarkdown?: string | undefined;
  onApply: () => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const { t } = useTranslation();
  const open = changes !== null;
  const compact = changes !== null && changes.length > 8;
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.querySelector('button[value="cancel"]')?.setAttribute('autofocus', '');
      element.showModal();
    }
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className="patch-review"
      aria-labelledby={title}
      onClose={({ currentTarget }) => {
        if (currentTarget.open) return;
        const choice = currentTarget.returnValue;
        currentTarget.returnValue = '';
        if (!open) return;
        if (choice === 'apply') onApply();
        else onCancel();
      }}
    >
      <header className="patch-review-head">
        <h2 id={title}>{t('editor.review')}</h2>
      </header>
      {changes && (
        <section className="patch-review-scroll" aria-label={t('editor.reviewChanges')}>
          <AnswerDetails summary={summary} messageMarkdown={messageMarkdown} />
          <ChangeList changes={changes} compact={compact} />
        </section>
      )}
      <form method="dialog" className="actions patch-review-actions">
        <Button type="submit" value="cancel">
          {t('editor.reviewCancel')}
        </Button>
        <Button type="submit" value="apply" appearance="primary">
          {compact
            ? t('editor.reviewApplyAll', { total: changes.length })
            : t('editor.reviewApply')}
        </Button>
      </form>
    </dialog>
  );
}

export function ChangeList({
  changes,
  compact,
}: {
  changes: readonly PatchReviewChange[];
  compact: boolean;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = term
    ? changes.filter(
        ({ path, before, after }) =>
          path.toLowerCase().includes(term) ||
          JSON.stringify(before)?.toLowerCase().includes(term) ||
          JSON.stringify(after)?.toLowerCase().includes(term),
      )
    : changes;
  return (
    <>
      {compact && (
        <div className="patch-review-search">
          <Icon name="search" />
          <input
            type="search"
            aria-label={t('editor.reviewSearch')}
            placeholder={t('editor.reviewSearch')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <span aria-live="polite">
            {matches.length} / {changes.length}
          </span>
        </div>
      )}
      <ul className="patch-review-list">
        {matches.map((change) => (
          <ChangeRow key={change.path} change={change} compact={compact} />
        ))}
      </ul>
    </>
  );
}

function isShortValue(value: unknown) {
  return (
    (value === null || typeof value !== 'object') &&
    (typeof value !== 'string' || value.length <= 240)
  );
}

function diffValue(value: unknown, other: unknown) {
  const text = JSON.stringify(value, null, 2);
  if (
    typeof value !== 'string' ||
    typeof other !== 'string' ||
    !isShortValue(value) ||
    !isShortValue(other)
  )
    return text;
  const chars = Array.from(text);
  const compared = Array.from(JSON.stringify(other));
  const limit = Math.min(chars.length, compared.length);
  let start = 0;
  while (start < limit && chars[start] === compared[start]) start++;
  let end = 0;
  while (end < limit - start && chars.at(-1 - end) === compared.at(-1 - end)) end++;
  const stop = chars.length - end;
  return (
    <>
      {chars.slice(0, start).join('')}
      <mark>{chars.slice(start, stop).join('')}</mark>
      {chars.slice(stop).join('')}
    </>
  );
}

function ChangeRow({ change, compact }: { change: PatchReviewChange; compact: boolean }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(
    () =>
      (!compact || change.connection) && isShortValue(change.before) && isShortValue(change.after),
  );
  const parts = change.path
    .slice(1)
    .split('/')
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
  const field = parts.at(-1);
  const binding =
    change.connection &&
    parts.at(-3) === 'defaultValue' &&
    ['id', 'connectionName', 'connectionId'].includes(field ?? '');
  const label = binding
    ? t('editor.reviewBinding', { name: parts.at(-2) })
    : field || t('editor.reviewRoot');
  return (
    <li>
      <details open={expanded} onToggle={({ currentTarget }) => setExpanded(currentTarget.open)}>
        <summary>
          {compact && !binding && parts.length > 1 && (
            <span className="patch-review-parent">{parts.slice(0, -1).join(' / ')} / </span>
          )}
          <strong>{label}</strong>
          {change.connection && (
            <span className="patch-review-connection">
              <Icon name="flow" />
              {t('editor.reviewConnection')}
            </span>
          )}
          <span className="patch-review-kind" data-kind={change.kind}>
            {t(`editor.reviewKind.${change.kind}`)}
          </span>
        </summary>
        {expanded && (
          <>
            <dl className="patch-review-values">
              {(['before', 'after'] as const).map((side) => {
                if (
                  (side === 'before' && change.kind === 'added') ||
                  (side === 'after' && change.kind === 'removed')
                )
                  return null;
                const before = side === 'before';
                return (
                  <div key={side} data-side={side}>
                    <dt>
                      <span aria-hidden="true">{before ? '−' : '+'}</span>
                      {t(before ? 'editor.reviewBefore' : 'editor.reviewAfter')}
                    </dt>
                    <dd>
                      <pre>
                        <code>{diffValue(change[side], change[before ? 'after' : 'before'])}</code>
                      </pre>
                    </dd>
                  </div>
                );
              })}
            </dl>
            <code className="patch-review-path">{change.path || t('editor.reviewRoot')}</code>
          </>
        )}
      </details>
    </li>
  );
}
