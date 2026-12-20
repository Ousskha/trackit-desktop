import { LayoutGrid } from "lucide-react";
import { db } from "@/lib/db";
import { useSettings } from "@/lib/live-store";
import { useLanguage } from "@/components/LanguageProvider";

export type TileSize = "big" | "medium" | "petit";
const ORDER: TileSize[] = ["petit", "medium", "big"];
const TXT = {
  ar: { title: "حجم البطاقات", petit: "صغير", medium: "متوسط", big: "كبير" },
  fr: { title: "Taille des cartes", petit: "Petit", medium: "Moyen", big: "Grand" },
  en: { title: "Card size", petit: "Small", medium: "Medium", big: "Large" },
};

/** Grid classes for the catalog page, per card size. */
export const catalogGrid = (size: TileSize) =>
  size === "big"
    ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
    : size === "petit"
      ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-9"
      : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7";

export function useTileSize(field: "tileSize" | "catalogTile"): TileSize {
  return useSettings()?.[field] || "medium";
}

/** Small button that cycles the card size. Sales/Purchases and the Catalog keep separate sizes. */
export default function TileSizeButton({ field }: { field: "tileSize" | "catalogTile" }) {
  const { lang } = useLanguage();
  const settings = useSettings();
  const t = TXT[lang as keyof typeof TXT] || TXT.en;
  const cur: TileSize = settings?.[field] || "medium";
  const next = ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length];
  return (
    <button
      type="button"
      title={`${t.title}: ${t[cur]}`}
      aria-label={t.title}
      disabled={!settings?.id}
      onClick={() => settings?.id && db.settings.update(settings.id, { [field]: next })}
      className="h-10 shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground hover:border-primary/40"
    >
      <LayoutGrid className="w-4 h-4" />
      <span>{t[cur]}</span>
    </button>
  );
}
