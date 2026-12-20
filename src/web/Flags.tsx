import { useId } from 'react';
import type { Locale } from './i18n/locales.js';

export function LanguageFlag({ locale }: { locale: Locale }) {
  const clipId = useId();
  return (
    <svg
      className="locale-flag"
      viewBox="0 0 20 14"
      width="20"
      height="14"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="0" width="20" height="14" rx="2" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {locale === 'ja' && (
          <>
            <rect width="20" height="14" fill="#ffffff" />
            <circle cx="10" cy="7" r="3.8" fill="#bc002d" />
          </>
        )}
        {locale === 'th' && (
          <>
            <rect width="20" height="14" fill="#a51931" />
            <rect y="2.33" width="20" height="9.34" fill="#f4f5f8" />
            <rect y="4.67" width="20" height="4.66" fill="#2d2a4a" />
          </>
        )}
        {locale === 'en' && (
          <>
            <rect width="20" height="14" fill="#ffffff" />
            <rect y="0" width="20" height="1.56" fill="#b22234" />
            <rect y="3.11" width="20" height="1.56" fill="#b22234" />
            <rect y="6.22" width="20" height="1.56" fill="#b22234" />
            <rect y="9.33" width="20" height="1.56" fill="#b22234" />
            <rect y="12.44" width="20" height="1.56" fill="#b22234" />
            <rect width="9" height="7.78" fill="#3c3b6e" />
            <circle cx="2" cy="1.8" r="0.55" fill="#ffffff" />
            <circle cx="4.5" cy="1.8" r="0.55" fill="#ffffff" />
            <circle cx="7" cy="1.8" r="0.55" fill="#ffffff" />
            <circle cx="3.25" cy="3.9" r="0.55" fill="#ffffff" />
            <circle cx="5.75" cy="3.9" r="0.55" fill="#ffffff" />
            <circle cx="2" cy="6" r="0.55" fill="#ffffff" />
            <circle cx="4.5" cy="6" r="0.55" fill="#ffffff" />
            <circle cx="7" cy="6" r="0.55" fill="#ffffff" />
          </>
        )}
      </g>
      <rect
        x="0.25"
        y="0.25"
        width="19.5"
        height="13.5"
        rx="1.75"
        fill="none"
        stroke="rgb(15 27 45 / 18%)"
        strokeWidth="0.5"
      />
    </svg>
  );
}
