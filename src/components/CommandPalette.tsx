import { useEffect, useMemo, useState } from "react";
import { useProducts } from "@/lib/live-store";
import { useNavigate } from "@/lib/router";
import { useLiveQuery } from "dexie-react-hooks";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { db } from "@/lib/db";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/command-palette";

export default function CommandPalette() {
  const { t } = useT(dict);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const nav = useNavigate();
  // Only load products/customers when the palette is actually open
  const products = useProducts();
  const customers = useLiveQuery(() => open ? db.customers.toArray() : Promise.resolve([]), [open]) || [];

  const destinations = useMemo(() => [
    { path: "/", label: t("home"), keywords: "dashboard accueil home الرئيسية" },
    { path: "/products", label: t("products"), keywords: "product produits categories منتج منتجات أصناف" },
    { path: "/sales", label: t("sales"), keywords: "sales ventes بيع مبيعات" },
    { path: "/purchases", label: t("purchases"), keywords: "purchases achats شراء مشتريات" },
    { path: "/stock", label: t("stockPage"), keywords: "stock inventaire مخزون" },
    { path: "/customers", label: t("customers"), keywords: "customers clients زبون زبائن" },
    { path: "/suppliers", label: t("suppliers"), keywords: "suppliers fournisseurs مورد موردين" },
    { path: "/debts?tab=customers", label: t("debtsOwed"), keywords: "customer debts créances ديون تحصيل" },
    { path: "/debts?tab=suppliers", label: t("debtsIOwe"), keywords: "supplier debts dettes ديون تسديد" },
    { path: "/debts?tab=payments", label: t("debtsPayments"), keywords: "payments règlements تسويات تحصيل تسديد" },
    { path: "/profits", label: t("profits"), keywords: "profits bénéfices ربح أرباح" },
  ], [t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl/Cmd + K
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
      // F1 to open
      if (e.key === "F1") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (path: string) => {
    setOpen(false);
    setQuery("");
    nav(path);
  };

  const normalizedQuery = query.trim().toLowerCase();
  const topProducts = useMemo(() => {
    if (!normalizedQuery) return [];
    return products
      .filter((p) =>
        p.name.toLowerCase().includes(normalizedQuery) ||
        (p.category || "").toLowerCase().includes(normalizedQuery) ||
        (p.barcode || "").includes(normalizedQuery),
      )
      .slice(0, 25);
  }, [products, normalizedQuery]);
  const topCustomers = useMemo(() => {
    if (!normalizedQuery) return [];
    return customers.filter((c) => c.name.toLowerCase().includes(normalizedQuery)).slice(0, 15);
  }, [customers, normalizedQuery]);
  const matchingDestinations = useMemo(() => {
    if (!normalizedQuery) return [];
    return destinations.filter((destination) => `${destination.label} ${destination.keywords}`.toLowerCase().includes(normalizedQuery)).slice(0, 8);
  }, [normalizedQuery, destinations]);

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder={t("placeholder")}
      />
      <CommandList className="max-h-[420px]">
        {normalizedQuery && <CommandEmpty>{t("noResults")}</CommandEmpty>}

        {normalizedQuery && (
          <CommandGroup>
            {matchingDestinations.map((destination) => (
              <CommandItem key={destination.path} value={`${destination.label} ${destination.keywords}`} onSelect={() => go(destination.path)}>
                <span className="flex-1 font-semibold">{destination.label}</span>
                <span className="text-xs text-muted-foreground">{t("openPage")}</span>
              </CommandItem>
            ))}
            {topProducts.length > 0 && (
              <>
              {topProducts.map((p) => (
                <CommandItem
                  key={`p-${p.id}`}
                  value={`product ${p.name} ${p.category || ""} ${p.barcode || ""}`}
                  onSelect={() => go(`/sales/new?addProduct=${p.id}`)}
                >
                    <span className="flex-1 truncate font-semibold">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{t("stock")}: {p.stock}</span>
                </CommandItem>
              ))}
              </>
            )}
            {topCustomers.length > 0 && (
              <>
              {topCustomers.map((c) => (
                <CommandItem key={`c-${c.id}`} value={`customer ${c.name}`} onSelect={() => go("/customers")}>
                    <span className="flex-1 truncate font-semibold">{c.name}</span>
                    <span className="text-xs text-muted-foreground">{t("customer")}</span>
                </CommandItem>
              ))}
              </>
            )}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
