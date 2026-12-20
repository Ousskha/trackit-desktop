import { useCallback, useMemo } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { tNs, type Ns } from "@/lib/i18n-ns";

/**
 * Page-scoped translation hook. Each page owns a small dictionary so the whole
 * app can be translated without a single giant file.
 */
export function useT(dict: Ns) {
  const { lang, dir } = useLanguage();
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => tNs(dict, lang, key, vars),
    [dict, lang],
  );
  return useMemo(() => ({ t, lang, dir }), [t, lang, dir]);
}
