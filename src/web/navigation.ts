import { createHashRouter, createPath } from 'react-router-dom';

export function screenDepth(pathname: string): number {
  if (pathname === '/') return 0;
  if (/^\/environments\/[^/]+$/.test(pathname)) return 1;
  if (/^\/environments\/[^/]+\/flows\/[^/]+$/.test(pathname)) return 2;
  return -1;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function supportsViewTransitions(): boolean {
  return typeof document !== 'undefined' && typeof document.startViewTransition === 'function';
}

export function historyOwner(entry = window.navigation?.currentEntry) {
  const state: unknown = entry?.getState();
  return typeof state === 'string' ? state : undefined;
}

export function markHistoryOwner(owner: string) {
  if (window.navigation && historyOwner() !== owner)
    window.navigation.updateCurrentEntry({ state: owner });
}

export function createWorkspaceRouter(routes: Parameters<typeof createHashRouter>[0]) {
  const bootstrap = window.history.state?.idx === undefined;
  const router = createHashRouter(routes);
  const location = router.state.location;
  // Only a newly arrived document needs ancestors. Reload and POP already have a stack.
  const match =
    bootstrap && /^\/environments\/([^/]+)(?:\/flows\/([^/]+))?$/.exec(location.pathname);
  if (!match) return router;

  const owner = crypto.randomUUID();
  const environment = `/environments/${match[1]}`;
  void router.navigate('/', { replace: true });
  markHistoryOwner(owner);
  if (match[2]) {
    void router.navigate(environment, { state: { seededParent: '/' } });
    markHistoryOwner(owner);
  }
  void router.navigate(createPath(location), {
    state: { seededParent: match[2] ? environment : '/' },
  });
  markHistoryOwner(owner);
  return router;
}
