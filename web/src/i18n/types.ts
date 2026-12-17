export type AppLocale = 'vi' | 'en';

export const LOCALE_STORAGE_KEY = 'vinteo_ops_locale_v1';

export type DeepTranslationShape<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepTranslationShape<T[K]>;
};
