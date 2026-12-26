import type { Lang } from "./i18n";

/** Small shared UI strings used by generic components that cannot hold a dictionary. */
export const UI_LABELS: Record<Lang, { close: string; notifications: string; keyboard: string; textEditor: string; hide: string }> = {
  ar: { close: "إغلاق", notifications: "الإشعارات", keyboard: "لوحة المفاتيح", textEditor: "محرر النص الموسع", hide: "إخفاء" },
  fr: { close: "Fermer", notifications: "Notifications", keyboard: "Clavier", textEditor: "Éditeur de texte étendu", hide: "Masquer" },
  en: { close: "Close", notifications: "Notifications", keyboard: "Keyboard", textEditor: "Expanded text editor", hide: "Hide" },
};
