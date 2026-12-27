import type { CatLang } from "./render";

/** Up to 8 product photos for the cover, taken round-robin so every section is represented. */
export function coverCollage(sections: { items: { image?: string }[] }[]): string[] {
  const out: string[] = [];
  for (let round = 0; out.length < 8 && round < 8; round++)
    for (const s of sections) { const im = s.items.filter((i) => i.image)[round]?.image; if (im && !out.includes(im)) out.push(im); if (out.length >= 8) break; }
  return out;
}

/** "د.م." / "DH": an Arabic symbol never appears on a French/English catalogue. */
export function currencyFor(raw: string | undefined, lang: CatLang) {
  const c = (raw || "").trim();
  if (lang === "ar") return !c || /^(dh|mad)\.?$/i.test(c) ? "د.م." : c;
  return !c || /[\u0600-\u06FF]/.test(c) ? "DH" : c;
}

