import { Button, Checkbox, Field, Input, Select } from '@fluentui/react-components';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SourceSpan } from '../../../core/analysis.js';
import { isRecord } from '../../../core/definition.js';
import {
  type Frequency,
  planRecurrence,
  RECURRENCE_LIMITS,
  recurrenceSettings,
  WEEKDAYS,
} from '../../../core/recurrence.js';
import { triggerFact } from '../../../core/trigger-facts.js';
import { WINDOWS_TIME_ZONES } from '../../../core/windows-time-zones.js';
import { Icon } from '../../Icons.js';
import type { EditorController } from './controller.js';
import { EditorTool } from './EditorTool.js';
import { ToolbarPopover } from './ToolbarPopover.js';
import './recurrence.css';

type Props = { controller: EditorController; reveal: (span: SourceSpan) => void };

function triggerIcon(kind: ReturnType<typeof triggerFact>['kind']) {
  switch (kind) {
    case 'recurrence':
    case 'slidingWindow':
      return 'clock';
    case 'manual':
      return 'manualTrigger';
    case 'requestHttp':
    case 'http':
    case 'webhook':
      return 'globe';
    default:
      return 'flash';
  }
}

export function Recurrence({ controller, reveal }: Props) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const triggerButton = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const { analysis } = controller;
  const settings = recurrenceSettings(analysis);
  const item = settings.find(({ name }) => name === selected);
  const triggers = analysis.ok ? Object.entries(analysis.definition.triggers) : [];
  const version = controller.modified.getVersionId();
  useLayoutEffect(() => {
    if (selected === null) return;
    triggerButton.current?.focus();
    dialog.current?.showModal();
  }, [selected]);
  const single = triggers[0];
  if (!single) return null;
  const kind = triggerFact(single[1]).kind;
  const soleSchedule = triggers.length === 1 && settings.length === 1;
  const detailLabel = t('editor.triggers', { count: triggers.length });
  const triggerLabel =
    triggers.length === 1
      ? t(kind === 'unknown' ? 'editor.triggerUnknown' : `browse.trigger.${kind}`)
      : detailLabel;

  return (
    <>
      {soleSchedule ? (
        <EditorTool
          glyph="clock"
          label={t('recurrence.title')}
          aria-haspopup="dialog"
          onClick={() => setSelected(single[0])}
        />
      ) : (
        <ToolbarPopover
          triggerRef={triggerButton}
          glyph={triggers.length === 1 ? triggerIcon(kind) : 'flash'}
          label={triggerLabel}
          triggerText={triggers.length > 1 ? triggers.length : undefined}
          triggerClassName={triggers.length > 1 ? 'editor-trigger-count' : undefined}
          surfaceLabel={detailLabel}
          surfaceRole="group"
          surfaceClassName="editor-assistance"
        >
          {({ preview, close }) => (
            <>
              <h2>{detailLabel}</h2>
              <ul className="editor-trigger-list">
                {triggers.map(([name, trigger]) => {
                  const { kind, connector, operationId } = triggerFact(trigger);
                  const label = t(
                    kind === 'unknown' ? 'editor.triggerUnknown' : `browse.trigger.${kind}`,
                  );
                  const rawType =
                    kind === 'unknown' && isRecord(trigger) && typeof trigger.type === 'string'
                      ? trigger.type
                      : undefined;
                  const detail = [label, rawType, connector, operationId]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li key={name}>
                      <Icon name={triggerIcon(kind)} />
                      <div>
                        <strong>{name}</strong>
                        <small>{detail}</small>
                      </div>
                      {settings.some((setting) => setting.name === name) && (
                        <EditorTool
                          glyph="edit"
                          label={t('editor.triggerSchedule', { name })}
                          aria-haspopup="dialog"
                          tabIndex={preview ? -1 : undefined}
                          onClick={() => {
                            close();
                            setSelected(name);
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </ToolbarPopover>
      )}
      <dialog
        ref={dialog}
        className="recurrence-dialog"
        aria-label={t('recurrence.title')}
        onClose={() => setSelected(null)}
      >
        {item && (
          <Settings
            key={`${item.name}:${version}`}
            controller={controller}
            item={item}
            version={version}
            reveal={reveal}
            close={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </>
  );
}
function Settings({
  controller,
  item,
  version,
  close,
  reveal,
}: Props & {
  item: ReturnType<typeof recurrenceSettings>[number];
  version: number;
  close: () => void;
}) {
  const { t } = useTranslation();
  const zones = useId();
  const [form, setForm] = useState(item.form);
  const maximum = RECURRENCE_LIMITS[form.frequency];
  const plan = planRecurrence(controller.analysis, item.name, form);
  const blocked = controller.busy || controller.document.capability === 'draft';
  const daily = form.frequency === 'Day' || form.frequency === 'Week';
  const zone = WINDOWS_TIME_ZONES.find(({ id }) => id === form.timeZone);
  const { preservedFields } = item;
  function rawField(key: Parameters<typeof preservedFields.get>[0], label: string) {
    const source = preservedFields.get(key);
    if (!source) return null;
    const title = t('recurrence.openJSON', { field: source.field });
    return (
      <div className="recurrence-source">
        <span>{label}</span>
        <Button
          appearance="transparent"
          aria-label={title}
          title={title}
          icon={<Icon name="arrowRight" />}
          iconPosition="after"
          onClick={() => {
            close();
            reveal(source.span);
          }}
        >
          <code>{source.text}</code>JSON
        </Button>
      </div>
    );
  }
  return (
    <div className="recurrence-form">
      <h2>{item.name}</h2>
      <div className="recurrence-fields">
        <Field label={t('recurrence.frequency')}>
          <Select
            value={form.frequency}
            disabled={blocked}
            onChange={(_, data) => setForm({ ...form, frequency: data.value as Frequency })}
          >
            {(Object.keys(RECURRENCE_LIMITS) as Frequency[]).map((frequency) => (
              <option key={frequency} value={frequency}>
                {t(`recurrence.${frequency}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={t('recurrence.interval', { unit: t(`recurrence.${form.frequency}`), maximum })}
        >
          <Input
            type="number"
            min={1}
            max={maximum}
            step={1}
            value={form.interval}
            disabled={blocked}
            onChange={(_, data) => setForm({ ...form, interval: data.value })}
          />
        </Field>
        {rawField('startTime', t('recurrence.startTime')) ?? (
          <Field
            label={t('recurrence.startTime')}
            hint={
              typeof item.value.startTime === 'string'
                ? t('recurrence.storedStart', { value: item.value.startTime })
                : null
            }
          >
            <Input
              type="datetime-local"
              lang="en-GB"
              step={1}
              value={form.startTime}
              disabled={blocked}
              onChange={(_, data) => setForm({ ...form, startTime: data.value })}
            />
          </Field>
        )}
        {rawField('timeZone', t('recurrence.timeZone')) ?? (
          <Field
            label={t('recurrence.timeZone')}
            hint={zone?.label ?? null}
            title={t('recurrence.clockHelp')}
          >
            <Input
              list={zones}
              value={form.timeZone}
              placeholder="Tokyo Standard Time"
              disabled={blocked}
              onChange={(_, data) => setForm({ ...form, timeZone: data.value })}
            />
            <datalist id={zones}>
              {WINDOWS_TIME_ZONES.map(({ id, label }) => (
                <option key={id} value={id} label={label} />
              ))}
            </datalist>
          </Field>
        )}
        {rawField('schedule', 'schedule') ?? (
          <>
            {rawField('hoursText', t('recurrence.hours')) ??
              ((daily || form.hoursText || item.form.hoursText) && (
                <Field label={t('recurrence.hours')}>
                  <Input
                    value={form.hoursText}
                    placeholder="9, 17"
                    disabled={blocked}
                    onChange={(_, data) => setForm({ ...form, hoursText: data.value })}
                  />
                </Field>
              ))}
            {rawField('minutesText', t('recurrence.minutes')) ??
              ((daily || form.minutesText || item.form.minutesText) && (
                <Field label={t('recurrence.minutes')}>
                  <Input
                    value={form.minutesText}
                    placeholder="0, 30"
                    disabled={blocked}
                    onChange={(_, data) => setForm({ ...form, minutesText: data.value })}
                  />
                </Field>
              ))}
          </>
        )}
      </div>
      {!preservedFields.has('schedule') &&
        (rawField('weekDays', t('recurrence.weekDays')) ??
          ((form.frequency === 'Week' ||
            form.weekDays.length > 0 ||
            item.form.weekDays.length > 0) && (
            <fieldset className="recurrence-weekdays" disabled={blocked}>
              <legend>{t('recurrence.weekDays')}</legend>
              {WEEKDAYS.map((day) => (
                <Checkbox
                  key={day}
                  label={t(`recurrence.${day}`)}
                  checked={form.weekDays.includes(day)}
                  onChange={(_, data) =>
                    setForm({
                      ...form,
                      weekDays: data.checked
                        ? [...form.weekDays, day]
                        : form.weekDays.filter((value) => value !== day),
                    })
                  }
                />
              ))}
            </fieldset>
          )))}
      {item.unsupported.length > 0 && (
        <p>{t('recurrence.advancedPreserved', { fields: item.unsupported.join(', ') })}</p>
      )}
      {!plan.ok && <p role="status">{t(`recurrence.${plan.error}`)}</p>}
      <div className="actions">
        <Button onClick={close}>{t('editor.reviewCancel')}</Button>
        <Button
          appearance="primary"
          title={t('recurrence.scope')}
          disabled={blocked || !plan.ok || !plan.changed}
          onClick={async () => {
            await controller.setRecurrence(item.name, form, version);
            if (!controller.error) close();
          }}
        >
          {t('recurrence.apply')}
        </Button>
      </div>
    </div>
  );
}
