import { useEffect, useState } from "react";
import { useNavigate } from "@/lib/router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hasAnyUser, listUsers, login, createUser, getLoginLockStatus } from "@/lib/auth";
import { ensureSettings } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { toast } from "sonner";
import { CheckCircle2, Eye, EyeOff, LogIn, ShieldCheck } from "lucide-react";
import TrackitLogo from "@/components/TrackitLogo";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/auth";

export default function Auth() {
  const { t } = useT(dict);
  const nav = useNavigate();
  const [firstRun, setFirstRun] = useState(false);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [remember, setRemember] = useState(true);
  const [users, setUsers] = useState<{ name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [lockRemaining, setLockRemaining] = useState(0);

  useEffect(() => {
    (async () => {
      await ensureSettings();
      const any = await hasAnyUser();
      setFirstRun(!any);
      const list = await listUsers();
      setUsers(list.filter((u) => u.active !== false).map((u) => ({ name: u.name })));
      const remembered = localStorage.getItem("app_remember_user_id");
      if (remembered) nav("/");
    })();
  }, [nav]);

  // Lockout countdown timer
  useEffect(() => {
    const tick = () => {
      const { locked, remainingMs } = getLoginLockStatus();
      setLockRemaining(locked ? Math.ceil(remainingMs / 1000) : 0);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !pin.trim()) {
      toast.error(t("fillFields"));
      return;
    }
    setLoading(true);
    try {
      if (firstRun) {
        // First user is always admin (bootstrap)
        await createUser(name.trim(), pin.trim(), "admin");
        toast.success(t("adminAccountCreated"));
      }
      const u = await login(name.trim(), pin.trim(), remember);
      if (!u) {
        if (getLoginLockStatus().locked) {
          toast.error(t("locked"));
          setLockRemaining(Math.ceil(getLoginLockStatus().remainingMs / 1000));
        } else {
          toast.error(t("invalidCredentials"));
        }
        return;
      }
      await logActivity("login");
      nav("/");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* Brand panel */}
      <div className="hidden lg:flex flex-col justify-between bg-primary text-primary-foreground p-10 xl:p-14">
        <div className="flex items-center gap-3">
          <TrackitLogo size={36} />
          <div>
            <p className="font-semibold text-base leading-none tracking-tight">Trackit</p>
            <p className="text-[9px] tracking-[0.18em] uppercase text-primary-foreground/60 mt-1.5">{t("tagline")}</p>
          </div>
        </div>

        <div className="max-w-md">
          <h2 className="text-3xl xl:text-4xl font-semibold leading-tight tracking-tight">{t("heroTitle")}</h2>
          <p className="text-primary-foreground/60 mt-4 text-sm leading-relaxed">{t("heroSubtitle")}</p>
          <ul className="mt-8 space-y-3">
            {[t("feature1"), t("feature2"), t("feature3")].map((f) => (
              <li key={f} className="flex items-center gap-2.5 text-sm">
                <CheckCircle2 className="w-4 h-4 text-primary-foreground/70 shrink-0" />
                <span className="text-primary-foreground/90">{f}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-primary-foreground/50">
          <ShieldCheck className="w-3.5 h-3.5" />
          {t("secure")}
        </div>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-5 py-10 sm:p-10">
        <div className="w-full max-w-[380px] animate-fade-in">
          <div className="flex items-center gap-2.5 mb-8 lg:hidden">
            <TrackitLogo size={34} />
            <div>
              <p className="font-semibold text-sm leading-none">Trackit</p>
              <p className="text-[9px] tracking-[0.16em] uppercase text-muted-foreground mt-1">{t("tagline")}</p>
            </div>
          </div>

          <p className="eyebrow mb-2">Trackit</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {firstRun ? t("setupAdminTitle") : t("loginTitle")}
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">{t("signInSubtitle")}</p>

          <form onSubmit={submit} className="space-y-4 mt-7">
            <div className="space-y-1.5">
              <Label>{t("username")}</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("usernamePlaceholder")}
                className="h-11"
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("pin")}</Label>
              <div className="relative">
                <Input
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                  className="h-11 tracking-widest text-center pe-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute inset-y-0 end-2 flex items-center justify-center w-9 text-muted-foreground hover:text-foreground"
                  tabIndex={-1}
                  aria-label={showPin ? t("hide") : t("show")}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!firstRun && (
              <label className="flex items-center gap-2 text-sm cursor-pointer select-none text-muted-foreground">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="w-4 h-4 accent-foreground"
                />
                {t("rememberMe")}
              </label>
            )}

            {lockRemaining > 0 && (
              <div className="text-center text-sm text-destructive font-medium">
                {t("lockedCountdown", { seconds: lockRemaining })}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full h-11" disabled={loading || lockRemaining > 0}>
              <LogIn className="w-4 h-4" />
              {firstRun ? t("createAndLogin") : t("login")}
            </Button>
          </form>

          {!firstRun && users.length > 0 && (
            <div className="mt-6 pt-6 border-t border-border">
              <p className="eyebrow mb-2.5">{t("usersLabel")}</p>
              <div className="flex flex-wrap gap-1.5">
                {users.map((u, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setName(u.name)}
                    className="px-2.5 py-1 rounded-lg border border-border bg-card text-xs text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                  >
                    {u.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="text-center text-[11px] text-muted-foreground mt-8">{t("footer")}</p>
        </div>
      </div>
    </div>
  );
}