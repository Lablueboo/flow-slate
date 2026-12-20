export const LANGUAGES = { ja: '日本語', th: 'ไทย', en: 'English' } as const;
export type Locale = keyof typeof LANGUAGES;
export const DEFAULT_LOCALE: Locale = 'ja';
export const LOCALE_STORAGE_KEY = 'flowslate:locale';
export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && Object.hasOwn(LANGUAGES, value);
}
export function readLocale(storage: () => Pick<Storage, 'getItem'>): Locale {
  try {
    const saved = storage().getItem(LOCALE_STORAGE_KEY);
    return isLocale(saved) ? saved : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}
export function saveLocale(storage: () => Pick<Storage, 'setItem'>, locale: Locale): boolean {
  try {
    storage().setItem(LOCALE_STORAGE_KEY, locale);
    return true;
  } catch {
    return false;
  }
}
