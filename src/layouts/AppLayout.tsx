import { NavLink, Outlet, useNavigate, useLocation } from "@/lib/router";
import { useSettings } from "@/lib/live-store";
import { Suspense, useEffect, useState } from "react";
import AppErrorBoundary from "@/components/AppErrorBoundary";
import { toast } from "sonner";
import { flushSync } from "react-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { currentUser, logout } from "@/lib/auth";
import { ensureSettings, type AppUser } from "@/lib/db";
import { hasPermission, PermissionKey } from "@/lib/permissions";
import { logActivity } from "@/lib/activity";
import { isRestoreMode, subscribeRestoreMode } from "@/lib/restore-mode";
import RestoreOverlay from "@/components/RestoreOverlay";
import NumberPadHost from "@/components/NumberPadHost";
import {
  LayoutDashboard,
  ShoppingCart,
  TrendingUp,
  Receipt,
  Truck,
  Users,
  Wallet,
  LogOut,
  Boxes,
  BookOpen,
  Warehouse,
  Menu,
  Settings as SettingsIcon,
  Search as SearchIcon,
  UserCog,
  Activity as ActivityIcon,
  History as HistoryIcon,
  FileArchive,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import TrackitLogo from "@/components/TrackitLogo";
import CommandPalette from "@/components/CommandPalette";
import TopBarControls from "@/components/TopBarControls";
import { useLanguage } from "@/components/LanguageProvider";
import { localeOf } from "@/lib/i18n";
import { useLicense, hasFeature } from "@/lib/license/runtime";
import { LicenseBanner, FeatureLocked } from "@/components/LicenseUI";
import type { Feature } from "@/lib/license/core";

const PATH_FEATURE: [string, Feature][] = [
  ["/sales", "sales"], ["/history", "sales"], ["/purchases", "purchases"], ["/stock", "stock"],
  ["/catalogue-pdf", "catalog"], ["/product-report", "catalog"], ["/catalog", "catalog"], ["/products", "catalog"], ["/categories", "catalog"], ["/customers", "customers"],
  ["/suppliers", "suppliers"], ["/debts", "debts"], ["/expenses", "expenses"], ["/profits", "profits"],
  ["/activity", "users"],
];
const featureOfPath = (p: string): Feature | undefined => PATH_FEATURE.find(([x]) => p === x || p.startsWith(x + "/") || p.startsWith(x + "_"))?.[1];

type NavItemDef = {
  to: string;
  icon: any;
  labelKey: import("@/lib/i18n").UiKey;
  end?: boolean;
  perm?: PermissionKey;
};

const NAV_GROUPS: { titleKey: import("@/lib/i18n").UiKey; items: NavItemDef[] }[] = [
  {
    titleKey: "navOperations",
    items: [
      { to: "/", icon: LayoutDashboard, labelKey: "home", end: true },
      { to: "/sales", icon: ShoppingCart, labelKey: "sales", perm: "sales" },
      { to: "/purchases", icon: Truck, labelKey: "purchases", perm: "purchases" },
      { to: "/history", icon: HistoryIcon, labelKey: "history", perm: "sales" },
    ],
  },
  {
    titleKey: "navInventory",
    items: [
      { to: "/catalog", icon: Boxes, labelKey: "navCatalog" },
      { to: "/catalogue-pdf", icon: BookOpen, labelKey: "navCataloguePdf", perm: "sales" },
      { to: "/product-report", icon: BookOpen, labelKey: "navProductReport", perm: "sales" },
      { to: "/stock", icon: Warehouse, labelKey: "stock", perm: "stock" },
    ],
  },
  {
    titleKey: "navRelations",
    items: [
      { to: "/customers", icon: Users, labelKey: "customers", perm: "customers" },
      { to: "/suppliers", icon: Truck, labelKey: "suppliers", perm: "suppliers" },
      { to: "/debts", icon: Wallet, labelKey: "debts", perm: "debts" },
    ],
  },
  {
    titleKey: "navFinance",
    items: [
      { to: "/expenses", icon: Receipt, labelKey: "expenses", perm: "expenses" },
      { to: "/profits", icon: TrendingUp, labelKey: "profits", perm: "profits" },
    ],
  },
  {
    titleKey: "navAdmin",
    items: [
      { to: "/activity", icon: ActivityIcon, labelKey: "activity", perm: "manage_users" },
    ],
  },
];

const ALL_NAV = NAV_GROUPS.flatMap((g) => g.items);

export default function AppLayout() {
  const nav = useNavigate();
  const location = useLocation();
  const { t, lang } = useLanguage();
  const [user, setUser] = useState<AppUser | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [logo, setLogo] = useState<string | undefined>();
  const [open, setOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const lic = useLicense();
  const [restoring, setRestoring] = useState(isRestoreMode());
  // Today's date differs between server and client (timezone/clock), so it
  // is only rendered after mount — rendering it during SSR mismatches.
  const [todayLabel, setTodayLabel] = useState("");

  useEffect(() => {
    setTodayLabel(new Date().toLocaleDateString(localeOf(lang), { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  }, [lang]);

  useEffect(() => {
    return subscribeRestoreMode((active) => {
      flushSync(() => setRestoring(active));
    });
  }, []);

  // Reactive settings — updates company name/logo instantly when saved
  const settingsData = useSettings();
  useEffect(() => {
    if (settingsData) {
      setCompanyName(settingsData.companyName);
      setLogo(settingsData.logo);
    }
  }, [settingsData]);

  useEffect(() => {
    (async () => {
      const u = await currentUser();
      if (!u) {
        nav("/auth");
        return;
      }
      setUser(u);
      setAuthChecked(true);
    })();
  }, [nav]);

  // During restore, unmount ALL page components (tears down useLiveQuery
  // subscriptions) and show only the blocking overlay.
  if (restoring) return <RestoreOverlay />;

  // Prevent any protected content from rendering before the auth check completes
  if (!authChecked) return null;

  const doLogout = async () => {
    await logActivity("logout");
    logout();
    nav("/auth");
  };

  const visibleNav = (items: NavItemDef[]) => items.filter((n) => (!n.perm || hasPermission(user, n.perm)) && hasFeature(lic, featureOfPath(n.to)));

  const desktopItems = visibleNav(ALL_NAV);

  // Compute current page label for the top bar
  const currentPath = location.pathname;
  const activeNav =
    ALL_NAV.find((n) => n.to === currentPath) ||
    ALL_NAV.find((n) => n.to !== "/" && currentPath.startsWith(n.to));
  const currentNavLabel = activeNav ? t(activeNav.labelKey) : "";
  const activeGroup = NAV_GROUPS.find((g) => g.items.includes(activeNav as NavItemDef));
  const currentGroupLabel = activeGroup ? t(activeGroup.titleKey) : t("premiumPos");
  const isCheckout = currentPath === "/sales" || currentPath === "/purchases";

  const openPalette = () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));

  return (
    <div className="min-h-[calc(100dvh-var(--app-banner-h,0px))] flex bg-background">
      <CommandPalette />

      {/* Sidebar — icon-over-label rail, always visible */}
      <aside className="bg-sidebar hidden lg:flex flex-col shrink-0 w-[92px] text-sidebar-foreground border-e border-sidebar-border sticky top-[var(--app-banner-h,0px)] h-[calc(100dvh-var(--app-banner-h,0px))]">
        <Brand logo={logo} companyName={companyName} compact />
        <nav className="flex-1 px-2 py-3 space-y-1 overflow-y-auto">
          {desktopItems.map((n) => (
            <NavItem key={n.to} {...n} label={t(n.labelKey)} stacked />
          ))}
        </nav>
        <SidebarLogout onLogout={doLogout} stacked />
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/50 animate-fade-in" onClick={() => setOpen(false)} />
          <aside className="bg-sidebar relative w-72 max-w-[85vw] text-sidebar-foreground border-e border-sidebar-border flex flex-col animate-slide-in-start rtl:animate-slide-in-end">
            <Brand logo={logo} companyName={companyName} />
            <nav className="flex-1 px-3 py-2 space-y-5 overflow-y-auto">
              {NAV_GROUPS.map((group) => {
                const items = visibleNav(group.items);
                if (items.length === 0) return null;
                return (
                  <div key={group.titleKey}>
                    <p className="eyebrow px-2.5 mb-1.5 text-sidebar-foreground/45">{t(group.titleKey)}</p>
                    <div className="space-y-0.5">
                      {items.map((n) => (
                        <NavItem key={n.to} {...n} label={t(n.labelKey)} onClick={() => setOpen(false)} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </nav>
            <SidebarLogout onLogout={doLogout} />
          </aside>
        </div>
      )}

      <main className={`flex-1 min-w-0 flex flex-col ${isCheckout ? "h-[calc(100dvh-var(--app-banner-h,0px))] overflow-hidden" : ""}`}>
        {/* Top bar */}
        <div className={`sticky ${isCheckout ? "top-0" : "top-[var(--app-banner-h,0px)]"} z-40 bg-background/80 backdrop-blur-md border-b border-border h-16 flex items-center gap-3 px-4 lg:px-8 shrink-0`}>
          <button
            onClick={() => setOpen(true)}
            className="lg:hidden p-2 -ms-1 rounded-lg hover:bg-secondary"
            aria-label={t("home")}
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="lg:hidden">
              <TrackitLogo size={22} />
            </span>
            <div className="min-w-0">
              <p className="eyebrow hidden sm:block">{currentGroupLabel}</p>
              <p className="font-semibold text-sm truncate leading-tight">{currentNavLabel}</p>
            </div>
          </div>

          {/* Centered date in the global header (client-only, see todayLabel) */}
          <div className="flex-1 flex items-center justify-center min-w-0">
            <span className="text-sm text-muted-foreground whitespace-nowrap">
              {todayLabel}
            </span>
          </div>

          <div className="ms-auto flex items-center gap-1.5">
            <button
              onClick={openPalette}
              className="hidden md:flex items-center gap-2 h-9 ps-3 pe-2 rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors min-w-[200px]"
              title={t("search")}
              aria-label={t("search")}
            >
              <SearchIcon className="w-4 h-4" />
              <span className="text-xs flex-1 text-start">{t("quickSearch")}</span>
              <kbd className="text-[10px] font-medium border border-border rounded px-1.5 py-0.5 bg-secondary">
                Ctrl K
              </kbd>
            </button>
            <button
              onClick={openPalette}
              className="md:hidden flex items-center justify-center w-9 h-9 rounded-xl border border-border bg-card text-muted-foreground"
              aria-label={t("search")}
            >
              <SearchIcon className="w-4 h-4" />
            </button>
            <TopBarControls onLogout={doLogout} />
            <div className="hidden sm:flex items-center gap-2 ms-1">
              <div className="hidden md:block text-end leading-tight">
                <p className="text-xs font-semibold truncate max-w-[140px]">{user?.name || ""}</p>
                <p className="text-[10px] text-muted-foreground truncate">{user?.role === "admin" ? "admin" : t("home")}</p>
              </div>
              <div className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-xs">
                {(user?.name || "?").charAt(0)}
              </div>
            </div>
          </div>
        </div>

        <div className={isCheckout ? "flex-1 min-h-0 flex flex-col" : "flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:pt-8 pb-10 w-full max-w-[1480px] mx-auto animate-fade-in"}>
          {/* Suspense boundary for lazy-loaded route pages (Profits, History,
              Debts, Stock). Fallback is null so the previous page stays
              visible until the new chunk arrives — no flash, no blank. */}
          <AppErrorBoundary resetKey={location.pathname} label="page">
            <Suspense fallback={<div className="flex justify-center py-24"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>}>
              <div className="shrink-0 empty:hidden"><LicenseBanner /></div>
              {hasFeature(lic, featureOfPath(location.pathname)) ? <Outlet /> : <FeatureLocked />}
            </Suspense>
          </AppErrorBoundary>
        </div>
      </main>

      <NumberPadHost />
    </div>
  );
}

function Brand({ logo, companyName, compact }: { logo?: string; companyName: string; compact?: boolean }) {
  const { t } = useLanguage();
  if (compact) {
    return (
      <div className="px-2 py-3.5 border-b border-sidebar-border flex flex-col items-center gap-1.5">
        <TrackitLogo size={32} />
        {logo && (
          <img src={logo} alt="" title={companyName} className="w-6 h-6 rounded-md object-cover" />
        )}
      </div>
    );
  }
  return (
    <div className="px-4 py-4 border-b border-sidebar-border">
      <div className="flex items-center gap-2.5">
        <TrackitLogo size={34} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[15px] leading-none tracking-tight">Trackit</p>
          <p className="text-[9px] text-sidebar-foreground/50 mt-1.5 tracking-[0.16em] uppercase">{t("premiumPos")}</p>
        </div>
      </div>
      {companyName && (
        <div className="mt-3 flex items-center gap-2 px-2.5 py-2 rounded-xl border border-sidebar-border bg-sidebar-accent/50">
          {logo ? (
            <img src={logo} className="w-6 h-6 rounded-md object-cover" alt="" />
          ) : (
            <Boxes className="w-3.5 h-3.5 text-sidebar-foreground/55" />
          )}
          <span className="text-xs font-medium truncate">{companyName}</span>
        </div>
      )}
    </div>
  );
}

function NavItem({ to, icon: Icon, label, end, onClick, stacked }: any) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      title={stacked ? label : undefined}
      className={({ isActive }) =>
        `rounded-xl transition-colors ${
          stacked
            ? "flex flex-col items-center justify-center gap-1 py-1.5 px-1 text-[10px] leading-tight text-center"
            : "flex items-center gap-3 h-10 px-3 text-[13px]"
        } ${
          isActive
            ? "bg-primary text-primary-foreground font-semibold shadow-sm"
            : "text-sidebar-foreground/65 hover:text-sidebar-foreground hover:bg-sidebar-accent/70 font-medium"
        }`
      }
    >
      <Icon className="w-[18px] h-[18px] shrink-0" />
      <span className={stacked ? "w-full truncate" : "truncate"}>{label}</span>
    </NavLink>
  );
}

function SidebarLogout({ onLogout, stacked }: { onLogout: () => void; stacked?: boolean }) {
  const { t } = useLanguage();
  return (
    <div className="p-2 border-t border-sidebar-border">
      <Button
        variant="ghost"
        onClick={onLogout}
        title={t("logout")}
        className={
          stacked
            ? "w-full h-auto flex-col gap-1 py-1.5 px-1 text-[10px] leading-tight font-medium text-sidebar-foreground/65 hover:text-destructive hover:bg-destructive/10"
            : "w-full h-10 justify-start gap-3 px-3 text-[13px] font-medium text-sidebar-foreground/65 hover:text-destructive hover:bg-destructive/10"
        }
      >
        <LogOut className="w-[18px] h-[18px]" />
        {t("logout")}
      </Button>
    </div>
  );
}
