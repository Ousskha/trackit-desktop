import type { Lang } from "./i18n";

/** A namespaced dictionary: one flat string map per supported language. */
export type Ns = Record<Lang, Record<string, string>>;

export function tNs(dict: Ns, lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let out = dict[lang]?.[key] ?? dict.ar?.[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  }
  return out;
}
