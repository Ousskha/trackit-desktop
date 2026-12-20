import { useState, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/filters";

/**
 * Shared filter panel. Every list page keeps only its search bar inline and
 * moves the rest of its filters (date, party, status, method…) inside this
 * sheet, so the page stays clean and the filters stay out of the way.
 */
export default function FilterSheet({
  activeCount = 0,
  onClear,
  children,
  className,
}: {
  activeCount?: number;
  onClear: () => void;
  children: ReactNode;
  className?: string;
}) {
  const { t } = useT(dict);
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        className={className || "h-11 shrink-0"}
        onClick={() => setOpen(true)}
        aria-label={t("filters")}
      >
        <SlidersHorizontal className="w-4 h-4" />
        <span className="hidden sm:inline">{t("filters")}</span>
        {activeCount > 0 && (
          <span className="ms-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
            {activeCount}
          </span>
        )}
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col gap-0">
          <SheetHeader className="px-5 py-4 border-b border-border pe-12">
            <SheetTitle className="text-start text-base">{t("filters")}</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-5">{children}</div>
          <div className="shrink-0 border-t border-border bg-background p-4 flex gap-2">
            <Button
              variant="secondary"
              className="flex-1 h-11"
              onClick={onClear}
              disabled={activeCount === 0}
            >
              <X className="w-4 h-4" /> {t("clear")}
            </Button>
            <Button variant="hero" className="flex-1 h-11" onClick={() => setOpen(false)}>
              {t("done")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="eyebrow">{label}</p>
      {children}
    </div>
  );
}
