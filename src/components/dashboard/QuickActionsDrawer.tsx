import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@/lib/router";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import type { AppUser } from "@/lib/db";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/dashboard";
import { QUICK_ACTION_GROUPS, QUICK_ACTIONS } from "@/components/dashboard/quick-actions-data";

const normalize = (value: string) => value.toLowerCase().replace(/[\u064B-\u065F\u0670]/g, "").trim();

/** Quick Actions drawer — searchable action panel opened from the dashboard. */
export default function QuickActionsDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, lang } = useT(dict);
  const navigate = useNavigate();
  const [user, setUser] = useState<AppUser | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    currentUser().then((u) => {
      if (active) setUser(u);
    });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const allowed = useMemo(
    () => QUICK_ACTIONS.filter((a) => !a.perm || !user || hasPermission(user, a.perm)),
    [user],
  );

  const term = normalize(query);

  const groups = useMemo(() => {
    const match = (a: (typeof QUICK_ACTIONS)[number]) => {
      if (!term) return true;
      const haystack = [a.labels.ar, a.labels.fr, a.labels.en, a.subs.ar, a.subs.fr, a.subs.en]
        .map(normalize)
        .join(" ");
      return haystack.includes(term);
    };
    return QUICK_ACTION_GROUPS.map((g) => ({
      ...g,
      actions: allowed.filter((a) => a.group === g.id && match(a)),
    })).filter((g) => g.actions.length > 0);
  }, [allowed, term]);

  const go = (to: string) => {
    onOpenChange(false);
    navigate(to);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          className="vf-drawer bg-card text-card-foreground border-s border-border"
          data-state={open ? "open" : "closed"}
        >
          <DialogPrimitive.Title className="sr-only">{t("quickActions")}</DialogPrimitive.Title>

          <div className="flex items-start justify-between gap-4 p-5 pb-3">
            <div className="min-w-0">
              <h2 className="text-xl font-semibold tracking-tight">{t("quickActions")}</h2>
              <p className="text-xs text-muted-foreground mt-1">{t("quickActionsSubtitle")}</p>
            </div>
            <DialogPrimitive.Close
              className="w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              aria-label={t("close")}
            >
              <X className="w-4 h-4" />
            </DialogPrimitive.Close>
          </div>

          <div className="px-5 pb-3 shrink-0">
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("searchActionsPlaceholder")}
                aria-label={t("searchActionsPlaceholder")}
                className="w-full h-11 ps-10 pe-10 rounded-xl border border-border bg-secondary/50 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-primary/50 transition-colors [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label={t("clearSearch")}
                  title={t("clearSearch")}
                  className="absolute end-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-8">
            {groups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-8 text-center">
                <Search className="w-6 h-6 mx-auto text-muted-foreground mb-2" />
                <p className="text-sm font-medium">{t("noActionsFound")}</p>
                <p className="text-[11px] text-muted-foreground mt-1">{t("noActionsFoundHint")}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {groups.map((g) => (
                  <section key={g.id}>
                    <p className="eyebrow mb-2">{g.title[lang as "ar" | "fr" | "en"] ?? g.title.ar}</p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {g.actions.map((a) => (
                        <button
                          key={a.to + a.group}
                          type="button"
                          className="flex items-center gap-3 w-full text-start rounded-xl border border-primary/30 bg-primary/10 px-3 py-2.5 transition-colors hover:bg-primary/15 hover:border-primary/50"
                          onClick={() => go(a.to)}
                        >
                          <span className="w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 bg-primary text-primary-foreground">
                            <a.icon className="w-[18px] h-[18px]" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[13px] font-semibold truncate text-primary">
                              {a.labels[lang as "ar" | "fr" | "en"] ?? a.labels.ar}
                            </span>
                            <span className="block text-[11px] text-muted-foreground truncate">
                              {a.subs[lang as "ar" | "fr" | "en"] ?? a.subs.ar}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
