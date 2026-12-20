import { Button } from '@fluentui/react-components';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SourceSpan } from '../../../core/analysis.js';
import { Icon } from '../../Icons.js';
import type { EditorController } from './controller.js';
import './applied-patch-navigation.css';

export function AppliedPatchNavigation({
  controller,
  reveal,
}: {
  controller: EditorController;
  reveal: (side: 'after', span: SourceSpan, focus?: boolean) => void;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const sourceButton = useRef<HTMLButtonElement>(null);
  const locations = controller.appliedLocations;
  const location = locations[index];
  useEffect(() => sourceButton.current?.focus(), []);
  useEffect(() => {
    if (location) reveal('after', location.span, false);
  }, [location, reveal]);
  if (!location) return null;
  const path = location.path || t('editor.reviewRoot');
  return (
    <nav className="applied-navigation" aria-label={t('editor.appliedLocations')}>
      <span className="applied-caption">{t('editor.appliedLocations')}</span>
      <button
        type="button"
        className="applied-source"
        ref={sourceButton}
        title={path}
        onClick={() => reveal('after', location.span)}
      >
        <span>{t(`editor.reviewKind.${location.kind}`)}</span>
        <code>{path}</code>
      </button>
      <div className="applied-controls">
        <Button
          appearance="subtle"
          size="small"
          disabledFocusable={index === 0}
          icon={<Icon name="arrowUp" />}
          title={t('editor.previousChange')}
          aria-label={t('editor.previousChange')}
          onClick={() => setIndex(index - 1)}
        />
        <span aria-live="polite" aria-atomic="true">
          {index + 1} / {locations.length}
          <span className="applied-sr-path"> {path}</span>
        </span>
        <Button
          appearance="subtle"
          size="small"
          disabledFocusable={index === locations.length - 1}
          icon={<Icon name="arrowDown" />}
          title={t('editor.nextChange')}
          aria-label={t('editor.nextChange')}
          onClick={() => setIndex(index + 1)}
        />
        <Button
          appearance="subtle"
          size="small"
          title={t('editor.closeChanges')}
          aria-label={t('editor.closeChanges')}
          icon={<span aria-hidden="true">×</span>}
          onClick={() => {
            controller.closeAppliedLocations();
            reveal('after', location.span);
          }}
        />
      </div>
    </nav>
  );
}
