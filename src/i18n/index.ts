import { useSyncExternalStore } from 'react';
import english from './locales/en.json';

export const languages = {
  en: 'English', hi: 'हिन्दी', es: 'Español', fr: 'Français', de: 'Deutsch',
  ja: '日本語', zh: '简体中文', pt: 'Português', ar: 'العربية',
} as const;
export type Locale = keyof typeof languages;
type Pack = typeof english;
export type Message = keyof Pack;
const loaders = import.meta.glob<Pack>('./locales/locale-*.json', { import: 'default' });
const storageKey = 'vajrapix.language';

function supported(code?: string | null): code is Locale {
  return !!code && Object.hasOwn(languages, code);
}

export function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(storageKey);
    if (supported(saved)) return saved;
  } catch { /* Private browsing may disable storage. */ }
  const code = navigator.language?.toLowerCase().split('-')[0];
  return supported(code) ? code : 'en';
}

function snapshot(locale: Locale, pack: Pack) {
  function t(key: Message, values?: Record<string, string | number>) {
    const phrase = pack[key] ?? english[key];
    return values ? phrase.replace(/{{(\w+)}}/g, (_, name: string) => String(values[name] ?? '')) : phrase;
  }
  // Catalog labels from workers are extensible. Never translate user content.
  function label(value: string) {
    return Object.hasOwn(english, value) ? t(value as Message) : value;
  }
  return { locale, t, label };
}

let current = snapshot('en', english);
let request = 0;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const read = () => current;
export const translate = (key: Message) => current.t(key);
export function useLanguage() {
  return useSyncExternalStore(subscribe, read, read);
}

export async function changeLanguage(locale: Locale, persist = true) {
  const id = ++request;
  const pack = locale === 'en' ? english : await loaders['./locales/locale-' + locale + '.json']!();
  if (id !== request) return;
  current = snapshot(locale, pack);
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  if (persist) {
    try { localStorage.setItem(storageKey, locale); } catch { /* Session only. */ }
  }
  listeners.forEach(listener => listener());
}
