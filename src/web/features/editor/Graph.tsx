import { lazy, Suspense, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SourceSpan } from '../../../core/analysis.js';
import { Icon } from '../../Icons.js';
import type { EditorController } from './controller.js';
import { EditorTool } from './EditorTool.js';
import type { GraphSide } from './graph-renderer.js';

const Panel = lazy(() => import('./GraphPanel.js'));
export type GraphProps = {
  controller: EditorController;
  reveal: (side: GraphSide, span: SourceSpan) => void;
};
export function Graph(props: GraphProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <EditorTool
        glyph="flow"
        label={t('graph.title')}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          setOpened(true);
          setOpen(true);
        }}
      />
      <dialog
        ref={dialog}
        className="graph-dialog"
        aria-label={t('graph.title')}
        onClose={(event) => {
          if (!event.currentTarget.open) setOpen(false);
        }}
      >
        <button
          type="button"
          className="graph-dialog-close"
          aria-label={t('settings.close')}
          title={t('settings.close')}
          onClick={() => dialog.current?.close()}
        >
          <Icon name="dismiss" />
        </button>
        {opened && (
          <Suspense fallback={<p role="status">{t('graph.loading')}</p>}>
            <Panel
              controller={props.controller}
              active={open}
              reveal={(side, span) => {
                dialog.current?.close();
                props.reveal(side, span);
              }}
            />
          </Suspense>
        )}
      </dialog>
    </>
  );
}
