import { useSyncExternalStore } from 'react';

type Lifetime = 'running' | 'restarted' | 'stopped' | 'exited';
let instance: string | null = null;
let state: Lifetime = 'running';
const events = new EventTarget();

function subscribe(update: () => void) {
  const channel = new BroadcastChannel('flowslate-lifetime');
  channel.onmessage = ({ data }) => {
    if (instance && data === instance) change('stopped');
  };
  events.addEventListener('change', update);
  return () => {
    events.removeEventListener('change', update);
    channel.close();
  };
}
function change(next: Lifetime) {
  if (state !== 'running') return;
  state = next;
  events.dispatchEvent(new Event('change'));
}
export const useLifetime = () => useSyncExternalStore(subscribe, () => state);
export const serverInstance = () => instance;
export function acceptsResponse(id: string | null) {
  instance ??= id;
  if (id && id !== instance) change('restarted');
  return state === 'running';
}
export function announceExit() {
  change('exited');
  const channel = new BroadcastChannel('flowslate-lifetime');
  channel.postMessage(instance);
  channel.close();
}
