import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { MOSAICS } from '@contracts/index';
import { vi } from './locales/vi';
import { LOCALE_STORAGE_KEY, type AppLocale } from './types';

export type { AppLocale } from './types';

function readStoredLocale(): AppLocale {
  if (typeof window === 'undefined') return 'vi';
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === 'en' || raw === 'vi') return raw;
  } catch {
    /* ignore storage restrictions */
  }
  return 'vi';
}

function syncDocumentLocale(locale: AppLocale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('lang', locale);
}

let enLoadPromise: Promise<void> | null = null;

async function ensureLocaleLoaded(locale: AppLocale): Promise<void> {
  if (locale === 'vi' || i18next.hasResourceBundle('en', 'translation')) return;
  if (!enLoadPromise) {
    enLoadPromise = import('./locales/en')
      .then(({ en }) => {
        i18next.addResourceBundle('en', 'translation', en, true, true);
      })
      .catch((err) => {
        enLoadPromise = null;
        throw err;
      });
  }
  await enLoadPromise;
}

const initialLocale = readStoredLocale();
syncDocumentLocale(initialLocale);

void i18next.use(initReactI18next).init({
  resources: {
    vi: { translation: vi },
  },
  lng: 'vi',
  fallbackLng: 'vi',
  interpolation: {
    escapeValue: false,
  },
  react: {
    useSuspense: false,
  },
});

export const i18nReady: Promise<void> =
  initialLocale === 'en'
    ? ensureLocaleLoaded('en')
        .then(() => i18next.changeLanguage('en'))
        .then(() => undefined)
        .catch(() => undefined)
    : Promise.resolve();

export function getAppLocale(): AppLocale {
  return i18next.language === 'en' ? 'en' : 'vi';
}

export function getIntlLocale(locale: AppLocale = getAppLocale()): string {
  return locale === 'en' ? 'en-US' : 'vi-VN';
}

export async function setAppLocale(locale: AppLocale): Promise<void> {
  syncDocumentLocale(locale);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      /* ignore storage restrictions */
    }
  }
  await ensureLocaleLoaded(locale);
  if (i18next.language !== locale) {
    await i18next.changeLanguage(locale);
  }
}

export function translateRole(role?: string | null, fallback?: string): string {
  if (!role) return fallback || '';
  const key = `roles.${role}`;
  if (i18next.exists(key)) return i18next.t(key);
  return fallback || role;
}

export function translateMosaic(code?: string | null, fallback?: string): string {
  if (!code) return i18next.t('mosaic.auto');
  const def = MOSAICS[code];
  if (def?.auto) {
    const autoKey = `mosaic.${def.auto}`;
    if (i18next.exists(autoKey)) return i18next.t(autoKey);
    return i18next.t('mosaic.auto');
  }
  if (def?.cells?.length) {
    const areas = def.cells.map((p) => p.w * p.h);
    const max = Math.max(...areas);
    const big = areas.filter((a) => a >= max * 0.5).length;
    if (def.name.includes('×')) return def.name;
    if (big === def.cells.length) return i18next.t('mosaic.cellsCount', { count: def.cells.length });
    return `${big}+${def.cells.length - big}`;
  }
  return fallback || def?.label || code;
}

export function translateLicenseBucket(key?: string, fallback?: string): string {
  if (!key) return fallback || '';
  const tKey = `licenses.${key}`;
  if (i18next.exists(tKey)) return i18next.t(tKey);
  return fallback || key;
}

export { i18next as i18n };
export default i18next;
