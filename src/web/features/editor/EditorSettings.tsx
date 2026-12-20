import { Button } from '@fluentui/react-components';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../Icons.js';
import { type DisplayPreferences, defaultDisplay, whitespaceModes } from './preferences.js';
import { ToolbarPopover } from './ToolbarPopover.js';
import './editor-settings.css';

export function EditorSettings({
  value,
  saved,
  disabled,
  onChange,
}: {
  value: DisplayPreferences;
  saved: boolean;
  disabled: boolean;
  onChange: (value: DisplayPreferences) => void;
}) {
  const title = useId();
  const { t } = useTranslation();
  return (
    <ToolbarPopover
      glyph="settings"
      label={t('settings.title')}
      disabled={disabled}
      ariaHasPopup="dialog"
      surfaceRole="dialog"
      surfaceLabelledBy={title}
      surfaceClassName="editor-settings"
    >
      {({ preview, close }) => (
        <>
          <h2 id={title}>{t('settings.title')}</h2>
          <label>
            <Icon name="fontSize" />
            {t('settings.fontSize')}
            <select
              tabIndex={preview ? -1 : undefined}
              value={value.fontSize}
              onChange={(event) => onChange({ ...value, fontSize: Number(event.target.value) })}
            >
              {Array.from({ length: 15 }, (_, index) => index + 10).map((size) => (
                <option key={size} value={size}>
                  {size} px
                </option>
              ))}
            </select>
          </label>
          <label>
            <Icon name="renderWhitespace" />
            {t('settings.renderWhitespace')}
            <select
              tabIndex={preview ? -1 : undefined}
              value={value.renderWhitespace}
              onChange={(event) =>
                onChange({
                  ...value,
                  renderWhitespace: event.target.value as DisplayPreferences['renderWhitespace'],
                })
              }
            >
              {whitespaceModes.map((mode) => (
                <option key={mode} value={mode}>
                  {t(`settings.whitespace.${mode}`)}
                </option>
              ))}
            </select>
          </label>
          {(
            [
              'wordWrap',
              'lineNumbers',
              'foldingEnabled',
              'stickyScrollEnabled',
              'minimapEnabled',
            ] as const
          ).map((key) => {
            const named = key === 'wordWrap' || key === 'lineNumbers';
            return (
              <label key={key}>
                <Icon name={key} />
                {t(`settings.${key}`)}
                <input
                  type="checkbox"
                  tabIndex={preview ? -1 : undefined}
                  checked={named ? value[key] === 'on' : value[key]}
                  onChange={({ currentTarget }) =>
                    onChange({
                      ...value,
                      [key]: named ? (currentTarget.checked ? 'on' : 'off') : currentTarget.checked,
                    })
                  }
                />
              </label>
            );
          })}
          {!saved && <p role="status">{t('settings.sessionOnly')}</p>}
          <div className="editor-settings-actions">
            <Button
              appearance="subtle"
              type="button"
              tabIndex={preview ? -1 : undefined}
              onClick={() => onChange(defaultDisplay)}
            >
              {t('settings.reset')}
            </Button>
            <Button type="button" tabIndex={preview ? -1 : undefined} onClick={() => close(true)}>
              {t('settings.close')}
            </Button>
          </div>
        </>
      )}
    </ToolbarPopover>
  );
}
