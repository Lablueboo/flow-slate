import { type ReactNode, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../Icons.js';
import type { EditorController } from './controller.js';

export function WorkflowStep({
  controller,
  step,
  title,
  tools,
  children,
}: {
  controller: EditorController;
  step: 1 | 2 | 3 | 4 | 5;
  title: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const heading = useId();
  const { current, completed } = controller.workflow;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (current === step && (step === 5 || (step === 3 && controller.workflow.recovery)))
      ref.current?.scrollIntoView({ block: 'nearest' });
  }, [current, step, controller]);
  const done = completed.includes(step);
  return (
    <section
      ref={ref}
      className="workflow-step"
      data-step={step}
      data-complete={done}
      aria-labelledby={heading}
      aria-current={current === step ? 'step' : undefined}
    >
      <div className="step-heading">
        <h2 id={heading}>
          <span className="step-number" aria-hidden="true">
            {done ? <Icon name="check" /> : step}
          </span>
          <span className="step-sr">
            {step} {done ? t('workflow.done') : ''}{' '}
          </span>
          {title}
        </h2>
        {tools && <div className="step-tools">{tools}</div>}
      </div>
      {children}
    </section>
  );
}
