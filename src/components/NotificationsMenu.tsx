import { useLiveQuery } from "dexie-react-hooks";
import { useProductsRaw, useSettings } from "@/lib/live-store";
import { Bell, PackageX, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLanguage } from "@/components/LanguageProvider";
import { useNavigate } from "@/lib/router";
import { db, ensureSettings, lowStockLimit } from "@/lib/db";
import { fmtQty } from "@/lib/format";

/**
 * Bell icon with a live badge: low-stock products + unpaid debts.
 * Clicking an entry navigates to the relevant page.
 */
export default function NotificationsMenu() {
  const { t } = useLanguage();
  const nav = useNavigate();

  const products = useProductsRaw();
  const settings = useSettings();
  const unpaidSales = useLiveQuery(
    () => db.sales.where("remaining").above(0.009).count(),
    [],
  );
  const unpaidPurchases = useLiveQuery(
    () => db.purchases.where("remaining").above(0.009).count(),
    [],
  );

  const lowStock = (products ?? []).filter(
    (p) => p.stock <= lowStockLimit(p, settings),
  );
  const debtCount = (unpaidSales ?? 0) + (unpaidPurchases ?? 0);
  const total = lowStock.length + debtCount;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          title={t("notifications")}
          aria-label={t("notifications")}
          className="h-9 w-9 relative"
        >
          <Bell className="w-4 h-4" />
          {total > 0 && (
            <span className="absolute -top-0.5 -end-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-h-[70vh] overflow-y-auto">
        <DropdownMenuLabel>{t("notifications")}</DropdownMenuLabel>
        <DropdownMenuSeparator />

        {total === 0 && (
          <p className="px-3 py-4 text-sm text-muted-foreground text-center">
            {t("noNotifications")}
          </p>
        )}

        {lowStock.length > 0 && (
          <>
            <DropdownMenuLabel className="text-xs text-muted-foreground flex items-center gap-1.5">
              <PackageX className="w-3.5 h-3.5" />
              {t("lowStockAlerts")} ({lowStock.length})
            </DropdownMenuLabel>
            {lowStock.slice(0, 8).map((p) => (
              <DropdownMenuItem
                key={p.id}
                onClick={() => nav("/stock")}
                className="flex items-center justify-between gap-2"
              >
                <span className="truncate">{p.name}</span>
                <span className="text-xs font-semibold text-destructive shrink-0">
                  {fmtQty(p.stock)}
                </span>
              </DropdownMenuItem>
            ))}
            {lowStock.length > 8 && (
              <DropdownMenuItem onClick={() => nav("/stock")}>
                +{lowStock.length - 8}
              </DropdownMenuItem>
            )}
          </>
        )}

        {debtCount > 0 && (
          <>
            {lowStock.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem
              onClick={() => nav("/debts")}
              className="flex items-center gap-2"
            >
              <Wallet className="w-4 h-4 text-muted-foreground shrink-0" />
              <span className="flex-1">{t("unpaidDebts")}</span>
              <span className="text-xs font-semibold text-destructive">
                {debtCount}
              </span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
