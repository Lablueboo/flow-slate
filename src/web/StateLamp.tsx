import { Tooltip } from '@fluentui/react-components';
import type { Flow } from '../contracts/browsing.js';

export function StateLamp({
  state,
  label,
  visuallyHidden = true,
}: {
  state: Flow['state'];
  label: string;
  visuallyHidden?: boolean;
}) {
  return (
    <>
      <Tooltip
        content={label}
        appearance="inverted"
        relationship="inaccessible"
        positioning="above"
        showDelay={200}
        hideDelay={80}
      >
        <span className="state-lamp" data-flow-state={state} aria-hidden="true">
          <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" focusable="false">
            {state === 'active' && (
              <>
                <circle cx="9" cy="9" r="8" fill="currentColor" fillOpacity="0.16" />
                <circle cx="9" cy="9" r="4.8" fill="currentColor" />
              </>
            )}
            {state === 'inactive' && (
              <circle cx="9" cy="9" r="4.8" fill="none" stroke="currentColor" strokeWidth="2" />
            )}
            {state === 'draft' && (
              <rect
                x="4.75"
                y="4.75"
                width="8.5"
                height="8.5"
                rx="1.6"
                transform="rotate(45 9 9)"
                fill="#fff1cc"
                stroke="currentColor"
                strokeWidth="1.8"
              />
            )}
            {state === 'unknown' && (
              <circle
                cx="9"
                cy="9"
                r="4.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeDasharray="2.2 2.6"
                strokeLinecap="round"
              />
            )}
          </svg>
        </span>
      </Tooltip>
      {visuallyHidden && <span className="visually-hidden">{label}</span>}
    </>
  );
}
