import { Avatar } from '@fluentui/react-components';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { Account } from '../../../contracts/browsing.js';
import { ApiFailure, api } from '../../api/client.js';
import { LanguageFlag } from '../../Flags.js';
import { Icon } from '../../Icons.js';
import { LANGUAGES, type Locale } from '../../i18n/locales.js';
import { otherTabEditing, useLeaveGuard } from '../../LeaveGuard.js';
import { useShell } from '../../Shell.js';

function accountInitials(name: string) {
  const source = name.includes('@') ? (name.split(/[+@]/)[0] ?? '') : name;
  const words = source.replace(/\([^)]*\)/g, ' ').match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu);
  if (!words) return '';
  return words
    .filter((_, index) => index === 0 || index === words.length - 1)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase();
}

export function AccountMenu({
  account,
  busy,
  switchAccount,
  signOut,
}: {
  account: Account;
  busy: boolean;
  switchAccount: () => void;
  signOut: () => void;
}) {
  const { t } = useTranslation();
  const { accountHost, locale, setLocale } = useShell();
  const guard = useLeaveGuard();
  const owner = `${account.tenantId}:${account.name.toLowerCase()}`;
  const { data: profile } = useQuery({
    queryKey: ['profile', owner],
    queryFn: ({ signal }) => api.profile(owner, signal),
    enabled: !busy,
    staleTime: 60_000,
  });
  const mail = profile?.mail || account.name;
  const displayName = profile?.displayName === mail ? '' : profile?.displayName;
  const initials = accountInitials(displayName || mail);
  const avatar = (size: 32 | 40) => (
    <Avatar
      size={size}
      color="brand"
      aria-hidden="true"
      initials={initials || null}
      image={profile?.photo ? { src: profile.photo } : null}
    />
  );
  const cancel = useRef<HTMLButtonElement>(null);
  const exitButton = useRef<HTMLButtonElement>(null);
  const [exit, setExit] = useState<'confirm' | 'sending' | 'otherTab' | 'failed' | 'busy' | null>(
    null,
  );
  const blocked = exit === 'otherTab' || exit === 'busy';
  const pending = guard.pending();
  async function quit() {
    setExit('sending');
    try {
      if (await otherTabEditing()) {
        setExit('otherTab');
        return;
      }
      if (guard.pending() === 'writing') {
        setExit('busy');
        return;
      }
      await api.exit();
    } catch (error) {
      setExit(error instanceof ApiFailure && error.code === 'AUTH_BUSY' ? 'busy' : 'failed');
    }
  }
  function requestExit() {
    if (exit === 'sending') return;
    if (pending === 'writing') {
      setExit('busy');
      return;
    }
    if (pending) {
      setExit('confirm');
      return;
    }
    void quit();
  }
  useEffect(() => {
    if (exit && exit !== 'sending') cancel.current?.focus();
  }, [exit]);
  const [state, setState] = useState<'closed' | 'hover' | 'pinned'>('closed');
  const [closing, setClosing] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const region = useRef<HTMLFieldSetElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stateRef = useRef(state);
  const closingRef = useRef(closing);
  stateRef.current = state;

  const clearTimers = useCallback(() => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    clearTimeout(exitTimer.current);
  }, []);
  const open = useCallback(
    (next: 'hover' | 'pinned') => {
      clearTimers();
      closingRef.current = false;
      setClosing(false);
      stateRef.current = next;
      setState(next);
    },
    [clearTimers],
  );
  const close = useCallback(
    (restoreFocus = false) => {
      if (stateRef.current === 'closed' || closingRef.current || exit === 'sending') return;
      setExit(null);
      clearTimers();
      if (restoreFocus) anchor.current?.focus();
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        stateRef.current = 'closed';
        closingRef.current = false;
        setState('closed');
        setClosing(false);
      } else {
        closingRef.current = true;
        setClosing(true);
        exitTimer.current = setTimeout(() => {
          stateRef.current = 'closed';
          closingRef.current = false;
          setState('closed');
          setClosing(false);
        }, 160);
      }
    },
    [clearTimers, exit],
  );
  useEffect(() => clearTimers, [clearTimers]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (document.querySelector('dialog:modal')) return;
      if (event.target instanceof Node && !region.current?.contains(event.target)) close();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (document.querySelector('dialog:modal')) return;
      if (event.key !== 'Escape' || stateRef.current === 'closed' || closingRef.current) return;
      event.preventDefault();
      if (exit && exit !== 'sending') {
        setExit(null);
        requestAnimationFrame(() => exitButton.current?.focus());
      } else close(true);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', onEscape);
    };
  }, [close, exit]);
  useEffect(() => {
    if (!busy) return;
    clearTimers();
    stateRef.current = 'closed';
    closingRef.current = false;
    setState('closed');
    setExit(null);
    setClosing(false);
  }, [busy, clearTimers]);
  if (!accountHost) return null;
  return createPortal(
    <fieldset
      ref={region}
      className="account-menu"
      aria-label={t('account.title')}
      data-account-open={state !== 'closed' && !closing}
      onPointerEnter={(event) => {
        if (event.pointerType === 'touch' || busy) return;
        clearTimeout(closeTimer.current);
        if (stateRef.current === 'closed' || closing)
          openTimer.current = setTimeout(() => open('hover'), 180);
      }}
      onPointerLeave={() => {
        clearTimeout(openTimer.current);
        if (stateRef.current === 'hover') closeTimer.current = setTimeout(() => close(), 240);
      }}
      onBlur={(event) => {
        if (stateRef.current === 'hover' && !event.currentTarget.contains(event.relatedTarget))
          closeTimer.current = setTimeout(() => close(), 240);
      }}
    >
      <button
        ref={anchor}
        type="button"
        className="icon-button account-avatar"
        aria-label={`${t('shell.account', { name: account.name })}${initials ? ` ${initials}` : ''}`}
        aria-expanded={state !== 'closed' && !closing}
        aria-controls="account-surface"
        disabled={busy}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible') && stateRef.current === 'closed')
            open('hover');
        }}
        onClick={() => {
          if (state === 'pinned' && !closing) close();
          else open('pinned');
        }}
      >
        {avatar(32)}
      </button>
      <fieldset
        hidden={state === 'closed'}
        id="account-surface"
        className={`account-surface${closing ? ' is-closing' : ''}`}
        aria-label={t('account.title')}
        inert={closing}
      >
        <div className="account-identity">
          {avatar(40)}
          <span title={account.name}>
            {displayName && <strong>{displayName}</strong>}
            {mail}
          </span>
        </div>
        {state !== 'closed' && !exit && (
          <fieldset className="account-language" aria-label={t('locale.label')}>
            {(Object.entries(LANGUAGES) as [Locale, string][]).map(([code, label]) => (
              <button
                key={code}
                type="button"
                className="account-language-option"
                aria-pressed={locale === code}
                disabled={busy}
                onClick={() => setLocale(code)}
              >
                <LanguageFlag locale={code} />
                <span>{label}</span>
              </button>
            ))}
          </fieldset>
        )}
        {state !== 'closed' &&
          (exit && exit !== 'sending' ? (
            <div className="exit-confirm">
              {!blocked && pending && (
                <section id="exit-message">
                  <p className="exit-warning">
                    {t(pending === 'uncertain' ? 'editor.unknown' : 'account.discard')}
                  </p>
                </section>
              )}
              {exit !== 'confirm' && (
                <p className="exit-warning" role="alert">
                  {t(`account.${exit}`)}
                </p>
              )}
              <div>
                <button
                  type="button"
                  ref={cancel}
                  onClick={() => {
                    setExit(null);
                    requestAnimationFrame(() => exitButton.current?.focus());
                  }}
                >
                  {t(blocked ? 'settings.close' : 'editor.reviewCancel')}
                </button>
                {!blocked && (
                  <button
                    type="button"
                    className="exit-submit"
                    aria-describedby="exit-message"
                    onClick={quit}
                  >
                    <Icon name="power" />
                    {t('account.exitNow')}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="account-actions">
              <button type="button" disabled={busy || exit === 'sending'} onClick={switchAccount}>
                <Icon name="personEdit" />
                {t('account.switch')}
              </button>
              <button type="button" disabled={busy || exit === 'sending'} onClick={signOut}>
                <Icon name="signIn" />
                {t('account.signOut')}
              </button>
              <button
                type="button"
                ref={exitButton}
                className="exit-button"
                disabled={exit === 'sending'}
                onClick={requestExit}
              >
                <Icon name="power" />
                {t('account.exit')}
              </button>
            </div>
          ))}
      </fieldset>
    </fieldset>,
    accountHost,
  );
}
