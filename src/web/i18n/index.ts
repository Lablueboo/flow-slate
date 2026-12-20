import { createInstance } from 'i18next';
import { en } from './en.js';
import { ja } from './ja.js';
import { readLocale } from './locales.js';
import { th } from './th.js';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof ja };
    returnNull: false;
    strictKeyChecks: true;
  }
}
export const i18n = createInstance();
await i18n.init({
  lng: readLocale(() => window.localStorage),
  fallbackLng: false,
  resources: { ja: { translation: ja }, th: { translation: th }, en: { translation: en } },
  keySeparator: false,
  returnNull: false,
  interpolation: { escapeValue: false },
});
document.documentElement.lang = i18n.language;
i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language;
});
