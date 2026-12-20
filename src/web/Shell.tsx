import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  Link,
  useLocation,
  useNavigate,
  useNavigationType,
  useSearchParams,
} from 'react-router-dom';
import type { Account, Environment } from '../contracts/browsing.js';
import brandIcon from './assets/flowslate-icon.png';
import { LanguageFlag } from './Flags.js';
import { environmentType } from './features/browsing/index.js';
import { Icon } from './Icons.js';
import { DEFAULT_LOCALE, isLocale, LANGUAGES, type Locale, saveLocale } from './i18n/locales.js';
import {
  historyOwner,
  markHistoryOwner,
  prefersReducedMotion,
  screenDepth,
  supportsViewTransitions,
} from './navigation.js';

export type ShellPage = {
  environment?: Pick<Environment, 'name' | 'type'> | undefined;
  find?: ((value: string, next: boolean) => void) | undefined;
};
type ShellTools = {
  accountHost: HTMLDivElement | null;
  account: (value: Account | null) => void;
  locale: Locale;
  setLocale: (value: Locale) => void;
  page: (pathname: string, value: ShellPage) => () => void;
  destination: (pathname: string) => string;
  lock: () => () => void;
  scrollTop: (pathname: string, value?: number) => number;
  setQueryParam: (key: string, value: string) => void;
  navigate: (to: string, options?: { state?: unknown }) => void;
  viewTransition: boolean;
};
const Context = createContext<ShellTools | null>(null);
export function useShell() {
  const shell = useContext(Context);
  if (!shell) throw new Error('Shell presentation requires the application shell.');
  return shell;
}
export function useShellPage(value: ShellPage) {
  const { page } = useShell();
  const { pathname } = useLocation();
  useLayoutEffect(() => page(pathname, value), [page, pathname, value]);
}
export function useShellLock(active: boolean) {
  const { lock } = useShell();
  useLayoutEffect(() => (active ? lock() : undefined), [active, lock]);
}

// Presentation-only coordination. Router owns history, Query owns remote data,
// AccountBoundary owns identity/actions, Monaco owns the document and find state.
export function Shell({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const [saved, setSaved] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [accountHost, setAccountHost] = useState<HTMLDivElement | null>(null);
  const [page, setPage] = useState<{ pathname: string; value: ShellPage; owner: symbol } | null>(
    null,
  );
  const [locks, setLocks] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const remembered = useRef(new Map<string, string>());
  const scrollPositions = useRef(new Map<string, number>());
  const editorSearch = useRef(new Map<string, string>());
  const [findQuery, setFindQuery] = useState('');
  const navigationOwner = useRef(historyOwner() ?? crypto.randomUUID());
  const lastIndex = useRef<number>(window.history.state?.idx ?? 0);
  const [canForward, setCanForward] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);
  const viewTransition = !reducedMotion && supportsViewTransitions();
  const previousDepth = useRef(screenDepth(location.pathname));
  const match = /^\/environments\/([^/]+)(?:\/flows\/([^/]+))?$/.exec(location.pathname);
  const kind = match?.[2]
    ? 'editor'
    : match
      ? 'flows'
      : location.pathname === '/'
        ? 'environments'
        : 'utility';
  const browsing = kind === 'environments' || kind === 'flows';
  const currentPage = page?.pathname === location.pathname ? page.value : null;
  const environmentTypeLabel = currentPage?.environment
    ? environmentType(currentPage.environment.type, i18n.language).label
    : '';
  const active = Boolean(account) && kind !== 'utility';
  const locked = locks > 0;
  const parent = kind === 'editor' ? `/environments/${match?.[1]}` : kind === 'flows' ? '/' : null;
  const locale: Locale = isLocale(i18n.language) ? i18n.language : DEFAULT_LOCALE;
  const setLocale = useCallback(
    (next: Locale) => {
      void i18n.changeLanguage(next);
      setSaved(saveLocale(() => window.localStorage, next));
    },
    [i18n],
  );

  const presentation = useMemo<Omit<ShellTools, 'setQueryParam' | 'navigate' | 'viewTransition'>>(
    () => ({
      accountHost,
      account: setAccount,
      locale,
      setLocale,
      page: (pathname, value) => {
        const owner = Symbol();
        setPage({ pathname, value, owner });
        return () => setPage((current) => (current?.owner === owner ? null : current));
      },
      destination: (pathname) => `${pathname}${remembered.current.get(pathname) ?? ''}`,
      scrollTop: (pathname, value) => {
        if (value !== undefined) scrollPositions.current.set(pathname, value);
        return scrollPositions.current.get(pathname) ?? 0;
      },
      lock: () => {
        setLocks((count) => count + 1);
        return () => setLocks((count) => count - 1);
      },
    }),
    [accountHost, locale, setLocale],
  );
  // This data-route owner preserves navigate options that descendant <Routes> drop.
  const setQueryParam = useCallback(
    (key: string, value: string) => {
      setSearch(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (value) next.set(key, value);
          else next.delete(key);
          return next;
        },
        { replace: true, state: location.state, flushSync: true },
      );
    },
    [setSearch, location.state],
  );
  const navigateWithTransition = useCallback(
    (to: string, options?: { state?: unknown }) => {
      void navigate(to, { ...options, viewTransition });
    },
    [navigate, viewTransition],
  );
  const tools = useMemo<ShellTools>(
    () => ({ ...presentation, setQueryParam, navigate: navigateWithTransition, viewTransition }),
    [presentation, setQueryParam, navigateWithTransition, viewTransition],
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, []);
  useLayoutEffect(() => {
    const nextDepth = screenDepth(location.pathname);
    if (previousDepth.current >= 0 && nextDepth >= 0 && nextDepth !== previousDepth.current) {
      document.documentElement.dataset.pageDirection =
        nextDepth > previousDepth.current ? 'forward' : 'backward';
    } else {
      delete document.documentElement.dataset.pageDirection;
    }
    previousDepth.current = nextDepth;
  }, [location.pathname]);
  useEffect(() => {
    return () => {
      delete document.documentElement.dataset.pageDirection;
    };
  }, []);

  const accountKey = account ? `${account.tenantId}:${account.name.toLowerCase()}` : '';
  const previousAccount = useRef<string | undefined>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: equal URLs can be distinct native entries.
  useLayoutEffect(() => {
    const changedAccount =
      previousAccount.current !== undefined && previousAccount.current !== accountKey;
    if (changedAccount) {
      remembered.current.clear();
      editorSearch.current.clear();
      scrollPositions.current.clear();
      navigationOwner.current = crypto.randomUUID();
    }
    if (accountKey || changedAccount) previousAccount.current = accountKey;

    const native = window.navigation;
    const owner = historyOwner();
    if (navigationType === 'POP' && owner && owner !== navigationOwner.current && !changedAccount) {
      markHistoryOwner(navigationOwner.current);
      void navigate('/', { replace: true });
      return;
    }
    markHistoryOwner(navigationOwner.current);

    if (browsing && !changedAccount) remembered.current.set(location.pathname, location.search);
    const next = native?.entries()[(native.currentEntry?.index ?? -1) + 1];
    const index: number = window.history.state?.idx ?? 0;
    if (changedAccount || navigationType === 'PUSH') lastIndex.current = index;
    setCanForward(
      native
        ? Boolean(next && historyOwner(next) === navigationOwner.current)
        : index < lastIndex.current,
    );
    setFindQuery(editorSearch.current.get(location.pathname) ?? '');
  }, [
    accountKey,
    browsing,
    location.key,
    location.pathname,
    location.search,
    navigate,
    navigationType,
  ]);

  const changeSearch = useCallback(
    (value: string) => {
      if (kind === 'editor') {
        editorSearch.current.set(location.pathname, value);
        setFindQuery(value);
        currentPage?.find?.(value, false);
      } else {
        setQueryParam('q', value);
      }
    },
    [kind, location.pathname, currentPage, setQueryParam],
  );
  useEffect(() => {
    if (!active || !browsing || locked) return;
    const typeToSearch = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.key.length !== 1 ||
        event.key === ' '
      )
        return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          'input,textarea,select,[contenteditable],[role="menu"],[role="menubar"],[role="listbox"],[role="combobox"],[role="dialog"],[aria-haspopup="true"],dialog,.monaco-editor',
        )
      )
        return;
      if (
        document.querySelector(
          'dialog[open], [data-account-open="true"], [data-search-blocker="true"]',
        )
      )
        return;
      event.preventDefault();
      input.current?.focus();
      changeSearch(event.key);
    };
    document.addEventListener('keydown', typeToSearch);
    return () => document.removeEventListener('keydown', typeToSearch);
  }, [active, browsing, locked, changeSearch]);
  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  function goParent() {
    if (!parent || locked) return;
    if (
      location.state?.seededParent === parent ||
      (location.state?.parent?.pathname === parent && location.state.parent.owner === accountKey)
    )
      void navigate(-1);
    else void navigate(tools.destination(parent), { viewTransition });
  }
  useEffect(() => {
    if (kind === 'editor' && currentPage?.find)
      currentPage.find(editorSearch.current.get(location.pathname) ?? '', false);
  }, [kind, location.pathname, currentPage?.find]);
  const searchLabel = t(
    kind === 'editor'
      ? 'shell.findJson'
      : kind === 'flows'
        ? 'shell.searchFlows'
        : 'shell.searchEnvironments',
  );
  return (
    <Context.Provider value={tools}>
      <div className="app-shell">
        <header className="app-header" inert={locked} aria-busy={locked}>
          <div className="header-left">
            <Link
              className="brand"
              to={tools.destination('/')}
              viewTransition={viewTransition && screenDepth(location.pathname) > 0}
              aria-label={t('shell.home')}
              title={t('shell.home')}
              onClick={(event) => {
                if (locked) event.preventDefault();
              }}
              aria-disabled={locked}
              tabIndex={locked ? -1 : undefined}
            >
              <img src={brandIcon} width="32" height="32" alt="" />
              <span className="brand-title">{t('app.title')}</span>
            </Link>
            {active && (
              <nav className="header-navigation" aria-label={t('shell.navigation')}>
                {parent ? (
                  <button
                    type="button"
                    className="icon-button"
                    disabled={locked}
                    title={t(kind === 'editor' ? 'shell.backFlows' : 'shell.backEnvironments')}
                    aria-label={t(kind === 'editor' ? 'shell.backFlows' : 'shell.backEnvironments')}
                    onClick={goParent}
                  >
                    <Icon name="back" />
                  </button>
                ) : (
                  <span className="header-nav-slot" aria-hidden="true" />
                )}
                {browsing && (
                  <button
                    type="button"
                    className="icon-button"
                    title={t('shell.forward')}
                    aria-label={t('shell.forward')}
                    disabled={locked || !canForward}
                    onClick={() => {
                      void navigate(1);
                    }}
                  >
                    <Icon name="arrowRight" />
                  </button>
                )}
              </nav>
            )}
          </div>
          <div className="header-search">
            {active && (
              <>
                <Icon name="search" />
                <input
                  ref={input}
                  type="search"
                  aria-label={searchLabel}
                  placeholder={searchLabel}
                  value={kind === 'editor' ? findQuery : (search.get('q') ?? '')}
                  disabled={locked}
                  onChange={(event) => changeSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      changeSearch('');
                    }
                    if (event.key === 'Enter' && kind === 'editor') {
                      event.preventDefault();
                      currentPage?.find?.(findQuery, true);
                      input.current?.focus();
                    }
                  }}
                />
              </>
            )}
          </div>
          <div className="header-side">
            {active && currentPage?.environment && (
              <div
                className="header-context"
                title={
                  environmentTypeLabel
                    ? `${currentPage.environment.name} · ${environmentTypeLabel}`
                    : currentPage.environment.name
                }
              >
                <Icon name="cloud" />
                <span className="header-context-name">{currentPage.environment.name}</span>
                {environmentTypeLabel && (
                  <span className="header-context-type">{environmentTypeLabel}</span>
                )}
              </div>
            )}
            {!account && (
              <HeaderLanguagePicker locale={locale} disabled={locked} onSelect={setLocale} />
            )}
            <div className="header-account" ref={setAccountHost} />
          </div>
        </header>
        {!saved && (
          <p className="notice storage" role="status">
            {t('locale.sessionOnly')}
          </p>
        )}
        <div className="shell-main" inert={locked}>
          {children}
        </div>
      </div>
    </Context.Provider>
  );
}

function HeaderLanguagePicker({
  locale,
  disabled,
  onSelect,
}: {
  locale: Locale;
  disabled: boolean;
  onSelect: (value: Locale) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);
  return (
    <div className="language" ref={container}>
      <button
        ref={trigger}
        type="button"
        className="language-trigger"
        aria-label={`${t('locale.label')}: ${LANGUAGES[locale]}`}
        aria-expanded={!disabled && open}
        aria-controls={menuId}
        disabled={disabled}
        title={t('locale.label')}
        onClick={() => setOpen((current) => !current)}
      >
        <LanguageFlag locale={locale} />
        <span className="language-trigger-name">{LANGUAGES[locale]}</span>
        <Icon name="chevronDown" />
      </button>
      {!disabled && open && (
        <fieldset
          id={menuId}
          className="language-popover language-options"
          data-search-blocker="true"
          aria-label={t('locale.label')}
        >
          {(Object.entries(LANGUAGES) as [Locale, string][]).map(([code, label]) => (
            <button
              key={code}
              type="button"
              className="language-option"
              aria-pressed={locale === code}
              onClick={() => {
                onSelect(code);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <LanguageFlag locale={code} />
              <span>{label}</span>
            </button>
          ))}
        </fieldset>
      )}
    </div>
  );
}
