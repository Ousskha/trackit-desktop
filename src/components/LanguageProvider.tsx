import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { db, ensureSettings } from "@/lib/db";
import { setFormatLanguage } from "@/lib/format";
import { dirOf, tUi, type Lang, type UiKey } from "@/lib/i18n";

type LanguageContextValue = {
  lang: Lang;
  dir: "rtl" | "ltr";
  setLanguage: (lang: Lang) => Promise<void>;
  t: (key: UiKey) => string;
};

const LanguageContext = createContext<LanguageContextValue>({
  lang: "ar",
  dir: "rtl",
  setLanguage: async () => undefined,
  t: (key) => tUi("ar", key),
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("ar");

  useEffect(() => {
    let active = true;
    ensureSettings().then((settings) => {
      if (active) setLang(settings.language || "ar");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const dir = dirOf(lang);
    setFormatLanguage(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.body.dir = dir;
  }, [lang]);

  const setLanguage = useCallback(async (next: Lang) => {
    setLang(next);
    const settings = await ensureSettings();
    if (settings.id !== undefined) await db.settings.update(settings.id, { language: next });
  }, []);

  return (
    <LanguageContext.Provider value={{ lang, dir: dirOf(lang), setLanguage, t: (key) => tUi(lang, key) }}>
      {children}
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => useContext(LanguageContext);