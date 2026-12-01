import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  isDefaultPublicPath,
  localeFromNavigator,
  localeFromPathname,
} from "../lib/localized-routes.js";
import en from "./locales/en.json";
import ja from "./locales/ja.json";
import ko from "./locales/ko.json";
import zhCN from "./locales/zh-CN.json";
import zhTW from "./locales/zh-TW.json";

const pathLocale = localeFromPathname(window.location.pathname);
const browserLocale = localeFromNavigator(navigator.languages ?? [navigator.language]);
const initialLocale =
  pathLocale ?? (isDefaultPublicPath(window.location.pathname) ? browserLocale : undefined);

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      "zh-CN": { translation: zhCN },
      en: { translation: en },
      "zh-TW": { translation: zhTW },
      ja: { translation: ja },
      ko: { translation: ko },
    },
    fallbackLng: "en",
    detection: {
      order: ["localStorage", "navigator"],
      lookupLocalStorage: LOCALE_STORAGE_KEY,
      caches: ["localStorage"],
    },
    lng: initialLocale,
    interpolation: { escapeValue: false },
  });

if (pathLocale) {
  localStorage.setItem(LOCALE_STORAGE_KEY, pathLocale);
} else if (!localStorage.getItem(LOCALE_STORAGE_KEY)) {
  localStorage.setItem(LOCALE_STORAGE_KEY, DEFAULT_LOCALE);
}

export default i18n;
