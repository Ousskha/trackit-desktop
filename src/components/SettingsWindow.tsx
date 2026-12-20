import { lazy, Suspense, useEffect, useState } from "react";
import { Settings as SettingsIcon, X, Moon, Sun, Palette, Languages, Check, Building2, FileText, UserCog, DatabaseBackup, AlertTriangle, Volume2, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTheme } from "@/components/ThemeProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { LANGS, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { db } from "@/lib/db";
import { useSettings } from "@/lib/live-store";
import { currentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import DocFieldsSettings from "@/components/DocFieldsSettings";

const CompanySection = lazy(() => import("@/components/SettingsSections").then((m) => ({ default: m.CompanySection })));
const LicenseSection = lazy(() => import("@/components/LicenseUI").then((m) => ({ default: m.LicenseSection })));
const BackupCard = lazy(() => import("@/components/SettingsSections").then((m) => ({ default: m.BackupCard })));
const FactoryResetCard = lazy(() => import("@/components/SettingsSections").then((m) => ({ default: m.FactoryResetCard })));
const UsersPage = lazy(() => import("@/pages/Users"));

const NAMES = {
  ar: { company: "معلومات الشركة", docs: "حقول الوثائق", users: "المستخدمون", backup: "النسخ الاحتياطي", reset: "إعادة الضبط", sound: "التنبيهات الصوتية", on: "مفعّلة", off: "معطّلة" },
  fr: { company: "Infos société", docs: "Champs des documents", users: "Utilisateurs", backup: "Sauvegarde", reset: "Réinitialisation", sound: "Alertes sonores", on: "Activées", off: "Désactivées" },
  en: { company: "Company info", docs: "Document fields", users: "Users", backup: "Backup", reset: "Factory reset", sound: "Sound alerts", on: "On", off: "Off" },
};

type Section = "appearance" | "language" | "company" | "docs" | "users" | "backup" | "license" | "reset";

/**
 * Windows-10-style settings window: title bar with close button, a
 * category sidebar on the start side, and the settings content.
 * Holds the appearance (dark/light) and language choices that used
 * to live as icons in the top bar.
 */
export default function SettingsWindow({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, lang } = useLanguage();
  const n = NAMES[lang as keyof typeof NAMES] || NAMES.en;
  const [section, setSection] = useState<Section>("appearance");
  const [canUsers, setCanUsers] = useState(false);
  useEffect(() => {
    if (open) currentUser().then((u) => setCanUsers(hasPermission(u, "manage_users"))).catch(() => {});
  }, [open]);
  const categories: { key: Section; label: string; icon: typeof Palette }[] = [
    { key: "appearance", label: t("appearance"), icon: Palette },
    { key: "language", label: t("language"), icon: Languages },
    { key: "company", label: n.company, icon: Building2 },
    { key: "docs", label: n.docs, icon: FileText },
    ...(canUsers ? [{ key: "users" as Section, label: n.users, icon: UserCog }] : []),
    { key: "backup", label: n.backup, icon: DatabaseBackup },
    { key: "license", label: lang === "ar" ? "الترخيص" : lang === "fr" ? "Licence" : "License", icon: ShieldCheck },
    { key: "reset", label: n.reset, icon: AlertTriangle },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-5xl p-0 gap-0 overflow-hidden [&>button]:hidden"
        aria-describedby={undefined}
      >
        {/* Windows-style title bar */}
        <div className="flex items-center gap-2.5 px-4 h-11 border-b border-border bg-secondary/50 shrink-0">
          <SettingsIcon className="w-4 h-4 text-primary" />
          <DialogTitle className="text-sm font-semibold flex-1 text-start">
            {t("settings")}
          </DialogTitle>
          <button
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className="w-11 h-8 -me-4 flex items-center justify-center text-muted-foreground hover:bg-destructive hover:text-destructive-foreground transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row h-[min(78vh,720px)]">
          {/* Category sidebar */}
          <nav className="sm:w-56 shrink-0 border-b sm:border-b-0 sm:border-e border-border bg-secondary/30 p-2 flex sm:flex-col gap-1 overflow-x-auto sm:overflow-y-auto">
            <p className="eyebrow px-2.5 py-1.5 hidden sm:block">{t("allSettings")}</p>
            {categories.map((c) => {
              const Icon = c.icon;
              const active = section === c.key;
              return (
                <button
                  key={c.key}
                  onClick={() => setSection(c.key)}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm text-start transition-colors flex-1 sm:flex-none",
                    active
                      ? "bg-primary/10 text-primary font-semibold border-s-2 border-primary"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground border-s-2 border-transparent",
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{c.label}</span>
                </button>
              );
            })}

          </nav>

          {/* Content */}
          <div className="flex-1 p-5 sm:p-6 overflow-y-auto">
            {section === "appearance" && <AppearanceSection />}
            {section === "language" && <LanguageSection />}
            <Suspense fallback={null}>
              {section === "company" && <CompanySection />}
              {section === "docs" && <DocFieldsSettings />}
              {section === "users" && canUsers && <UsersPage />}
              {section === "backup" && <BackupCard />}
              {section === "license" && <LicenseSection />}
              {section === "reset" && <FactoryResetCard />}
            </Suspense>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SoundToggle() {
  const { lang } = useLanguage();
  const n = NAMES[lang as keyof typeof NAMES] || NAMES.en;
  const settings = useSettings();
  const on = settings?.soundAlerts ?? true;
  return (
    <button
      type="button"
      onClick={() => settings?.id && db.settings.update(settings.id, { soundAlerts: !on })}
      className={cn("mt-6 h-11 w-full max-w-md rounded-xl border text-sm font-medium inline-flex items-center justify-between px-3.5", on ? "border-primary bg-secondary text-foreground" : "border-border text-muted-foreground")}
    >
      <span className="inline-flex items-center gap-2"><Volume2 className="w-4 h-4" /> {n.sound} · {on ? n.on : n.off}</span>
      <span className={cn("w-9 h-5 rounded-full relative", on ? "bg-primary" : "bg-border")}>
        <span className={cn("absolute top-0.5 w-4 h-4 rounded-full bg-background", on ? "end-0.5" : "start-0.5")} />
      </span>
    </button>
  );
}

function AppearanceSection() {
  const { t } = useLanguage();
  const { theme, setTheme } = useTheme();

  const options = [
    { value: "dark" as const, label: t("darkMode"), icon: Moon },
    { value: "light" as const, label: t("lightMode"), icon: Sun },
  ];

  return (
    <div>
      <h3 className="text-base font-semibold mb-1">{t("appearance")}</h3>
      <p className="text-sm text-muted-foreground mb-4">{t("theme")}</p>
      <div className="grid grid-cols-2 gap-3 max-w-md">
        {options.map((o) => {
          const Icon = o.icon;
          const active = theme === o.value;
          return (
            <button
              key={o.value}
              onClick={() => setTheme(o.value)}
              className={cn(
                "relative flex flex-col items-center gap-2 rounded-lg border-2 p-5 transition-colors",
                active
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
              )}
            >
              {active && (
                <span className="absolute top-2 end-2 w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                  <Check className="w-3 h-3" />
                </span>
              )}
              <Icon className="w-8 h-8" />
              <span className="text-sm font-medium">{o.label}</span>
            </button>
          );
        })}
      </div>
      <SoundToggle />
    </div>
  );
}

function LanguageSection() {
  const { t, lang, setLanguage } = useLanguage();

  return (
    <div>
      <h3 className="text-base font-semibold mb-1">{t("language")}</h3>
      <p className="text-sm text-muted-foreground mb-4">{t("languageHelp")}</p>
      <div className="space-y-2 max-w-md">
        {LANGS.map((l) => {
          const active = lang === l.value;
          return (
            <button
              key={l.value}
              onClick={() => setLanguage(l.value as Lang)}
              className={cn(
                "w-full flex items-center gap-3 rounded-lg border px-4 py-3 text-start transition-colors",
                active
                  ? "border-primary bg-primary/5 text-primary font-semibold"
                  : "border-border bg-card text-foreground hover:border-primary/40",
              )}
            >
              <Languages className="w-4 h-4 shrink-0 text-muted-foreground" />
              <span className="flex-1">{l.native}</span>
              <span className="text-xs text-muted-foreground">{l.label}</span>
              {active && <Check className="w-4 h-4 shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
