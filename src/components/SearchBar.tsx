import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/components/LanguageProvider";

const SHORT_PLACEHOLDERS: Record<string, string> = {
  ar: "بحث...",
  fr: "Recherche...",
  en: "Search...",
};

/**
 * Unified search bar — used on every catalog/list page.
 * Clean: icon + input only. Short placeholder "بحث..." / "Recherche..." / "Search...".
 */
export default function SearchBar({
  value,
  onChange,
  placeholder,
  className,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const { lang } = useLanguage();
  return (
    <div className={cn("relative", className)}>
      <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
      <Input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || SHORT_PLACEHOLDERS[lang] || "Search..."}
        className="ps-10 pe-10 h-11"
      />
    </div>
  );
}
