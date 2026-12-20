import { localeOf, type Lang } from "./i18n";

/** Active document language for number/date formatting (set by LanguageProvider). */
let currentLang: Lang = "ar";

export const getFormatLanguage = () => currentLang;

export function setFormatLanguage(lang: Lang) {
  currentLang = lang;
}

export const currencyOf = (lang: Lang = currentLang) => (lang === "ar" ? "د.م." : "DH");

export const fmtMoney = (n: number) =>
  `${(n || 0).toLocaleString(localeOf(currentLang), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currencyOf()}`;

export const fmtQty = (n: number) => `${(n || 0).toLocaleString(localeOf(currentLang))}`;

export const fmtDate = (ts: number) =>
  new Date(ts).toLocaleString(localeOf(currentLang), { dateStyle: "short", timeStyle: "short" });

export const fmtDateOnly = (ts: number) =>
  new Date(ts).toLocaleDateString(localeOf(currentLang), { dateStyle: "medium" });
