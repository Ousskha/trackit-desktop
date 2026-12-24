import { links } from "@/lib/deeplink";
import { useLiveQuery } from "dexie-react-hooks";
import { Link } from "@/lib/router";
import { useState } from "react";
import { db, todayRange } from "@/lib/db";
import { fmtMoney } from "@/lib/format";
import { useT } from "@/hooks/use-t";
import { returnsImpact } from "@/lib/finance";
import PageHeader from "@/components/ui/page-header";
import PageReportButton from "@/components/PageReportButton";
import StatCard from "@/components/ui/stat-card";
import QuickActionsDrawer from "@/components/dashboard/QuickActionsDrawer";
import DashActionTile from "@/components/dashboard/DashActionTile";
import dict from "@/locales/dashboard";
import {
  ShoppingCart,
  TrendingUp,
  Truck,
  Plus,
  Receipt,
  Zap,
  HandCoins,
  ArrowLeft,
  ArrowDownCircle,
  ArrowUpCircle,
} from "lucide-react";
import { localeOf } from "@/lib/i18n";

type LogKind = "sale" | "purchase" | "payment" | "expense";

type LogEntry = {
  key: string;
  kind: LogKind;
  date: number;
  title: string;
  sub?: string;
  amount: number;
  credit?: boolean;
  href: string;
};

export default function Dashboard() {
  const { t, lang } = useT(dict);
  const [quickOpen, setQuickOpen] = useState(false);

  const stats = useLiveQuery(async () => {
    const { start, end } = todayRange("day");
    const [todaySales, todayPurchases, todayPayments, todayExpenses, suppliers, unpaidSales, unpaidPurchases] =
      await Promise.all([
        db.sales.where("date").between(start, end).toArray(),
        db.purchases.where("date").between(start, end).toArray(),
        db.payments.where("date").between(start, end).toArray(),
        db.expenses.where("date").between(start, end).toArray(),
        db.suppliers.toArray(),
        db.sales.where("remaining").above(0.001).toArray(),
        db.purchases.where("remaining").above(0.001).toArray(),
      ]);

    const todayRet = await returnsImpact(start, end);
    const todayProfit = todaySales.reduce((a, s) => a + s.profit, 0) - todayRet.profit;
    const todayRevenue = todaySales.reduce((a, s) => a + s.total, 0) - todayRet.value;
    const purchasesTotal = todayPurchases.reduce((a, p) => a + p.total, 0);
    const purchaseGroups = new Set(todayPurchases.map((p) => p.groupId ?? `s${p.id}`));
    const customerDebts = unpaidSales.reduce((a, s) => a + s.remaining!, 0);
    const supplierDebts = unpaidPurchases.reduce((a, p) => a + p.remaining!, 0);

    const supplierNames = new Map(suppliers.map((s) => [s.id, s.name] as const));
    const log: LogEntry[] = [];
    for (const s of todaySales) {
      const remaining = s.total - s.paid;
      log.push({
        key: `sale-${s.id}`,
        kind: "sale",
        date: s.date,
        title: s.customerName || t("walkInCustomer"),
        sub: s.invoiceNumber,
        amount: s.total,
        credit: remaining > 0.001,
        href: links.sale(s.id!),
      });
    }
    const purchaseMap = new Map<string, LogEntry>();
    for (const p of todayPurchases) {
      const key = String(p.groupId ?? `s${p.id}`);
      const supplierName = supplierNames.get(p.supplierId) || "—";
      const existing = purchaseMap.get(key);
      if (existing) {
        existing.amount += p.total;
        existing.credit = existing.credit || p.total - p.paid > 0.001;
      } else {
        purchaseMap.set(key, {
          key: `purchase-${key}`,
          kind: "purchase",
          date: p.date,
          title: supplierName,
          sub: p.invoiceNumber,
          amount: p.total,
          credit: p.total - p.paid > 0.001,
          href: links.purchase(key.startsWith("s") ? key : `g${key}`),
        });
      }
    }
    log.push(...purchaseMap.values());
    for (const pay of todayPayments) {
      log.push({
        key: `pay-${pay.id}`,
        kind: "payment",
        date: pay.date,
        title: pay.type === "customer" ? t("collectDebt") : t("payDebt"),
        sub: pay.partyName || pay.refInvoiceNumber,
        amount: pay.amount,
        href: links.payment(pay.id!, pay.type),
      });
    }
    for (const ex of todayExpenses) {
      log.push({
        key: `exp-${ex.id}`,
        kind: "expense",
        date: ex.date,
        title: ex.description || t("newExpense"),
        sub: ex.category,
        amount: ex.amount,
        href: links.expense(ex.id!),
      });
    }
    log.sort((a, b) => b.date - a.date);

    return {
      todaySalesCount: todaySales.length,
      todayProfit,
      todayRevenue,
      purchasesTotal,
      purchasesCount: purchaseGroups.size,
      todayExpensesTotal: todayExpenses.reduce((a, e) => a + e.amount, 0),
      todayExpensesCount: todayExpenses.length,
      customerDebts,
      supplierDebts,
      log: log.slice(0, 20),
      logCount: log.length,
    };
  });

  if (!stats) return <div className="text-muted-foreground">{t("loading")}</div>;

  const dateLabel = new Date().toLocaleDateString(localeOf(lang), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={dateLabel} title={t("title")} subtitle={t("subtitle")} action={<PageReportButton kind="cash" kinds={["cash", "sales", "profit"]} />} />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <StatCard
          compact
          to="/profits"
          label={t("todayProfit")}
          value={fmtMoney(stats.todayProfit)}
          hint={t("operationsCount", { count: stats.todaySalesCount })}
          icon={TrendingUp}
        />
        <StatCard
          compact
          to="/history"
          label={t("todaySales")}
          value={fmtMoney(stats.todayRevenue)}
          hint={t("operationsCount", { count: stats.todaySalesCount })}
          icon={ShoppingCart}
        />
        <StatCard
          compact
          to="/history?tab=purchases"
          label={t("todayPurchases")}
          value={fmtMoney(stats.purchasesTotal)}
          hint={t("operationsCount", { count: stats.purchasesCount })}
          icon={Truck}
        />
        <StatCard
          compact
          to="/expenses"
          label={t("todayExpenses")}
          value={fmtMoney(stats.todayExpensesTotal)}
          hint={t("operationsCount", { count: stats.todayExpensesCount })}
          icon={Receipt}
        />
        <StatCard
          compact
          to="/debts?tab=customers"
          label={t("debtsOwedToMe")}
          value={fmtMoney(stats.customerDebts)}
          hint={t("fromCustomers")}
          icon={ArrowDownCircle}
        />
        <StatCard
          compact
          to="/debts?tab=suppliers"
          label={t("debtsIOwe")}
          value={fmtMoney(stats.supplierDebts)}
          hint={t("toSuppliers")}
          icon={ArrowUpCircle}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <DashActionTile to="/sales/new" icon={ShoppingCart} label={t("newSale")} sub={t("newSaleSub")} />
        <DashActionTile to="/purchases/new" icon={Truck} label={t("newPurchase")} sub={t("newPurchaseSub")} />
        <DashActionTile
          to="/catalog?tab=products"
          icon={Plus}
          label={t("newProduct")}
          sub={t("newProductSub")}
        />
        <DashActionTile
          onClick={() => setQuickOpen(true)}
          icon={Zap}
          label={t("quickServices")}
          sub={t("quickActionsSubtitle")}
        />
      </div>

      <section className="vf-table-shell">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-border">
          <div>
            <h2 className="font-semibold text-sm">{t("todayLog")}</h2>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {t("operationsCount", { count: stats.logCount })}
            </p>
          </div>
          <Link
            to="/activity"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            {t("viewAll")}
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
          </Link>
        </div>

        {stats.log.length === 0 ? (
          <div className="p-10 text-center">
            <Receipt className="w-7 h-7 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">{t("todayLogEmpty")}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {stats.log.map((e) => (
              <li key={e.key}>
                <Link
                  to={e.href}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-secondary/40 transition-colors"
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      e.kind === "sale"
                        ? "bg-primary/10 text-primary"
                        : e.kind === "purchase"
                          ? "bg-warning/15 text-warning"
                          : e.kind === "payment"
                            ? "bg-success/15 text-success"
                            : "bg-destructive/10 text-destructive"
                    }`}
                  >
                    {e.kind === "sale" ? (
                      <ShoppingCart className="w-4 h-4" />
                    ) : e.kind === "purchase" ? (
                      <Truck className="w-4 h-4" />
                    ) : e.kind === "payment" ? (
                      <HandCoins className="w-4 h-4" />
                    ) : (
                      <Receipt className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium truncate">{e.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {t(e.kind)} {e.sub ? `· ${e.sub}` : ""}
                    </p>
                  </div>
                  <div className="text-end shrink-0">
                    <p className="num text-[13px] font-semibold whitespace-nowrap">
                      {fmtMoney(e.amount)}
                    </p>
                    <p className="text-[10px] text-muted-foreground whitespace-nowrap">
                      {new Date(e.date).toLocaleTimeString(localeOf(lang), {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  {e.credit && (
                    <span className="hidden sm:inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium border border-destructive/40 text-destructive whitespace-nowrap">
                      {t("unpaid")}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <QuickActionsDrawer open={quickOpen} onOpenChange={setQuickOpen} />
    </div>
  );
}
