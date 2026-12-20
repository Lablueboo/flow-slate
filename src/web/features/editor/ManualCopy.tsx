import { Button } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../Icons.js';
import type { EditorController } from './controller.js';
export function PromptText({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <textarea
      readOnly
      aria-label={t('editor.prompt')}
      value={text}
      onFocus={(e) => e.currentTarget.select()}
    />
  );
}
export function ManualCopy({ controller }: { controller: EditorController }) {
  const { t } = useTranslation();
  const prompt = controller.handoff;
  if (prompt.kind !== 'prompt' || prompt.copied || controller.busy) return null;
  return (
    <>
      <p role="alert">{t('handoff.copyFailure')}</p>
      <PromptText text={prompt.text} />
      <div className="handoff-row">
        <Button onClick={() => controller.markCopied()}>{t('editor.copiedManually')}</Button>
        <Button icon={<Icon name="copy" />} onClick={() => void controller.copyManual()}>
          {t('handoff.recopy')}
        </Button>
      </div>
    </>
  );
}
