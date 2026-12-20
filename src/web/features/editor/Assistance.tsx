import { Button } from '@fluentui/react-components';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import type { Advisory, SourceSpan } from '../../../core/analysis.js';
import type { EditorController } from './controller.js';
import { EditorTool } from './EditorTool.js';
import { ToolbarPopover } from './ToolbarPopover.js';

export function Assistance({
  controller,
  reveal,
}: {
  controller: EditorController;
  reveal: (span: SourceSpan) => void;
}) {
  const { t } = useTranslation();
  const analysis = controller.analysis;
  const count = analysis.ok ? analysis.issues.length : 0;
  const checks = analysis.ok ? t('assist.findings', { count }) : t('assist.checks');
  const checksLabel = count ? `${t('assist.checks')} ${count}` : checks;

  function addIssue(issue: Advisory, close: () => void) {
    const request = t('assist.fixRequest', {
      issue: `[${issue.code}] ${t(`assist.${issue.code}`, { subject: issue.subject })}`,
      path: issue.action.pointer,
    });
    controller.changeRequest([controller.request, request].filter(Boolean).join('\n\n'));
    close();
    requestAnimationFrame(() => {
      const field = document.getElementById('ai-request');
      if (field instanceof HTMLTextAreaElement) {
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      }
    });
  }

  return (
    <>
      <ToolbarPopover
        glyph="list"
        label={t('assist.title')}
        surfaceLabel={t('assist.title')}
        surfaceClassName="editor-assistance editor-outline"
      >
        {({ preview, close }) =>
          analysis.ok ? (
            <>
              <h2>{t('assist.actions', { count: analysis.actions.length })}</h2>
              <ul className="action-outline">
                {analysis.actions.map((action) => (
                  <li
                    key={action.pointer}
                    style={{ paddingInlineStart: Math.min(action.depth, 8) * 12 }}
                  >
                    <Button
                      appearance="subtle"
                      title={action.pointer}
                      aria-label={action.name}
                      tabIndex={preview ? -1 : undefined}
                      onClick={() => {
                        close();
                        reveal(action.span);
                      }}
                    >
                      <span className="outline-name">
                        {Array.from(action.name.matchAll(/[^_]+_*|_+/gu), (part) => (
                          <Fragment key={part.index}>
                            {part[0]}
                            <wbr />
                          </Fragment>
                        ))}
                      </span>
                      <span className="outline-type" aria-hidden="true">
                        {action.type}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{t('assist.suspended')}</p>
          )
        }
      </ToolbarPopover>
      <ToolbarPopover
        glyph={count || !analysis.ok ? 'warning' : 'checkCircle'}
        label={checksLabel}
        triggerText={count || undefined}
        triggerClassName={count ? 'editor-findings' : undefined}
        surfaceLabel={checks}
        surfaceClassName="editor-assistance"
      >
        {({ preview, close }) =>
          analysis.ok ? (
            <>
              <h2 title={t('assist.advisory')}>{checks}</h2>
              {!count && <p>{t('assist.clear')}</p>}
              <ul className="analysis-issues">
                {analysis.issues.map((issue) => (
                  <li
                    key={JSON.stringify([
                      issue.action.pointer,
                      issue.code,
                      issue.span.start,
                      issue.span.end,
                    ])}
                  >
                    <Button
                      appearance="subtle"
                      tabIndex={preview ? -1 : undefined}
                      onClick={() => {
                        close();
                        reveal(issue.span);
                      }}
                      title={issue.action.pointer}
                    >
                      {!issue.code.startsWith('RUN_AFTER_') && (
                        <span className="issue-owner" aria-hidden="true">
                          {issue.action.name}
                        </span>
                      )}
                      {t(`assist.${issue.code}`, { subject: issue.subject })}
                    </Button>
                    <EditorTool
                      glyph="chat"
                      label={t('assist.fix')}
                      tabIndex={preview ? -1 : undefined}
                      disabled={controller.busy}
                      onClick={() => addIssue(issue, () => close())}
                    />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>{t('assist.suspended')}</p>
          )
        }
      </ToolbarPopover>
    </>
  );
}
