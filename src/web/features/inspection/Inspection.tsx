import { Button, Field, Textarea } from '@fluentui/react-components';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HTTP_LIMITS, type TransportError } from '../../../contracts/protocol.js';
import type { InspectionResult } from '../../../core/definition.js';
import { ApiFailure, inspect } from '../../api/client.js';

type Result = { kind: 'result'; value: InspectionResult } | { kind: 'error'; code: TransportError };

export function Inspection() {
  const { t, i18n } = useTranslation();
  const [text, setText] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );

  function changeText(value: string) {
    active.current?.abort();
    active.current = null;
    setText(value);
    setResult(null);
    setBusy(false);
  }
  async function submit() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setResult(null);
    try {
      const value = await inspect(text, controller.signal);
      if (active.current === controller && !controller.signal.aborted)
        setResult({ kind: 'result', value });
    } catch (error) {
      if (active.current === controller && !controller.signal.aborted) {
        setResult({
          kind: 'error',
          code: error instanceof ApiFailure ? error.code : 'RESPONSE_INVALID',
        });
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  const number = new Intl.NumberFormat(i18n.language);
  return (
    <main>
      <h1>{t('inspection.title')}</h1>
      <p className="notice">{t('inspection.notice')}</p>
      <Field label={t('definition.label')}>
        <Textarea
          className="definition"
          value={text}
          onChange={(_, data) => changeText(data.value)}
          placeholder={t('definition.placeholder')}
          resize="vertical"
        />
      </Field>
      <Button
        className="inspect"
        appearance="primary"
        disabled={busy || text.length === 0}
        onClick={() => {
          void submit();
        }}
      >
        {t(busy ? 'inspection.pending' : 'inspection.submit')}
      </Button>
      <div className="result" role="status" aria-live="polite" aria-busy={busy}>
        {result?.kind === 'error' && (
          <p>
            {t(`error.${result.code}`, {
              limitMiB: number.format(HTTP_LIMITS.definitionBytes / 1048576),
            })}
          </p>
        )}
        {result?.kind === 'result' &&
          (!result.value.ok ? (
            <p>{t(`error.${result.value.issue}`)}</p>
          ) : (
            <>
              <p>{t('inspection.success')}</p>
              <p>
                {t('inspection.summary', {
                  triggers: number.format(result.value.summary.triggers),
                  actions: number.format(result.value.summary.actions),
                })}
              </p>
            </>
          ))}
      </div>
    </main>
  );
}
