import { Button } from '@fluentui/react-components';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { reviewUploadConnections } from '../../../core/patch-review.js';
import { Icon } from '../../Icons.js';
import type { EditorController } from './controller.js';
import { ChangeList } from './PatchReview.js';
import './upload-confirmation.css';

export function UploadConfirmation({
  controller,
  environmentName,
  onCancel,
}: {
  controller: EditorController;
  environmentName: string;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const warning = useId();
  const { t } = useTranslation();
  const [review] = useState(() => {
    const { document, originalAnalysis: original, analysis: modified } = controller;
    return {
      document,
      original,
      modified,
      changes: original.ok && modified.ok ? reviewUploadConnections(original, modified) : [],
    };
  });
  const current = () =>
    controller.document === review.document &&
    controller.originalAnalysis === review.original &&
    controller.analysis === review.modified;
  const flowRp = review.document.provider === 'flowrp';
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    element.querySelector('button[value="cancel"]')?.setAttribute('autofocus', '');
    element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="patch-review upload-confirmation"
      aria-labelledby={title}
      aria-describedby={flowRp ? warning : undefined}
      onClose={({ currentTarget }) => {
        onCancel();
        if (currentTarget.returnValue === 'upload' && current()) void controller.upload();
      }}
    >
      <header className="patch-review-head">
        <h2 id={title}>
          <Icon name="cloud" />
          {review.document.name || t('editor.title')}
        </h2>
        <span className="confirmation-environment">{environmentName}</span>
      </header>
      <div className="patch-review-scroll">
        {flowRp && (
          <p id={warning} className="upload-concurrency">
            <Icon name="warning" />
            {t('editor.confirmProviderUpload')}
          </p>
        )}
        {!current() ? (
          <p className="error" role="alert">
            {t('error.STALE_OPERATION')}
          </p>
        ) : (
          review.changes.length > 0 && (
            <ChangeList changes={review.changes} compact={review.changes.length > 8} />
          )
        )}
      </div>
      <form method="dialog" className="actions patch-review-actions">
        <Button type="submit" value="cancel">
          {t('editor.reviewCancel')}
        </Button>
        <Button
          type="submit"
          value="upload"
          appearance="primary"
          disabled={!current() || !controller.writable}
        >
          {t('editor.confirmUpload')}
        </Button>
      </form>
    </dialog>
  );
}
