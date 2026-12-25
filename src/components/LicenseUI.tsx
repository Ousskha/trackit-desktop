import { ReactNode, useEffect, useRef, useState } from "react";
import { KeyRound, Copy, ShieldAlert, ShieldCheck, Upload, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import TrackitLogo from "@/components/TrackitLogo";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/license";
import { importLicense, initLicense, refreshFeed, removeLicense, useLicense } from "@/lib/license/runtime";

function useBoot() {
  useEffect(() => { void initLicense(); }, []);
}

/** Wraps the whole app. In production nothing renders until a valid licence is present. */
export function LicenseGate({ children }: { children: ReactNode }) {
  useBoot();
  const s = useLicense();
  // Fail closed: when enforced (always, until the Rust core says otherwise) nothing renders without a usable license.
  if (!s.enforced) return <><TestBanner />{children}</>;
  if (!s.ready) return null;
  if (!s.check.usable) return <Activation />;
  return <>{children}</>;
}

/** Persistent marker on every screen of an UNLICENSED-TEST build. */
export function TestBanner() {
  const s = useLicense();
  const ref = useRef<HTMLDivElement>(null);
  const shown = s.buildKind === "unlicensed-test";
  // Publish the banner height so full-height screens (checkout) subtract it instead of being pushed off-screen.
  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!shown || !el) { root.style.setProperty("--app-banner-h", "0px"); return; }
    const set = () => root.style.setProperty("--app-banner-h", `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set); ro.observe(el);
    return () => { ro.disconnect(); root.style.setProperty("--app-banner-h", "0px"); };
  }, [shown]);
  if (!shown) return null;
  return <div ref={ref} dir="ltr" className="sticky top-0 z-[100] bg-red-600 text-white text-center text-xs font-extrabold py-1 tracking-wide">UNLICENSED-TEST BUILD — LICENSE CHECK DISABLED — NOT FOR CUSTOMERS</div>;
}

function Activation() {
  const { t, dir } = useT(dict);
  const s = useLicense();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const submit = async (raw: string) => {
    if (!raw.trim()) return;
    setBusy(true);
    const r = await importLicense(raw);
    setBusy(false);
    if (r === "ok") toast.success(t("ok"));
    else toast.error(t("s_" + r));
  };
  const showState = s.check.state !== "not_activated";

  return (
    <div dir={dir} className="min-h-screen flex items-center justify-center p-4 bg-background text-foreground">
      <div className="w-full max-w-lg glass-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3"><TrackitLogo className="w-10 h-10" /><h1 className="text-xl font-extrabold">{t("title")}</h1></div>
        <p className="text-sm text-muted-foreground">{t("sub")}</p>
        {!s.configured && <p className="text-sm text-destructive flex gap-2"><ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />{t("notConfigured")}</p>}
        {showState && (
          <p className="text-sm font-semibold text-destructive flex gap-2"><ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />{t("s_" + s.check.state)}</p>
        )}
        {s.error && <p className="text-sm text-destructive">{t("nativeError")}</p>}
        <div>
          <label className="text-xs font-semibold text-muted-foreground">{t("deviceCode")}</label>
          <div className="mt-1 flex gap-2">
            <code dir="ltr" className="flex-1 rounded-lg bg-muted px-3 py-2 text-sm font-mono select-all break-all">{s.deviceCode || "…"}</code>
            <Button variant="outline" onClick={() => { navigator.clipboard?.writeText(s.deviceCode); toast.success(t("copied")); }}><Copy className="w-4 h-4 me-1" />{t("copy")}</Button>
          </div>
          {s.native && s.requestCode && (
            <div className="mt-2">
              <label className="text-xs font-semibold text-muted-foreground">{t("requestCode")}</label>
              <div className="mt-1 flex gap-2">
                <code dir="ltr" className="flex-1 rounded-lg bg-muted px-3 py-2 text-[11px] font-mono select-all break-all max-h-16 overflow-auto">{s.requestCode}</code>
                <Button variant="outline" onClick={() => { navigator.clipboard?.writeText(s.requestCode); toast.success(t("copied")); }}><Copy className="w-4 h-4 me-1" />{t("copy")}</Button>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1">{t("requestHint")}</p>
            </div>
          )}
          {s.native && s.lowEntropy && <p className="text-[11px] text-amber-600 mt-1">{t("lowEntropy")}</p>}
        </div>
        <div className="space-y-2">
          <input ref={file} type="file" accept=".json,.lic,.trackit,text/plain,application/json" hidden
            onChange={async (e) => { const f = e.target.files?.[0]; if (f) await submit(await f.text()); e.target.value = ""; }} />
          <Button className="w-full" onClick={() => file.current?.click()} disabled={busy}><Upload className="w-4 h-4 me-2" />{t("importFile")}</Button>
          <textarea dir="ltr" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("paste")} rows={3}
            className="w-full rounded-lg border bg-transparent p-2 text-xs font-mono" />
          {text.trim() && <Button variant="secondary" className="w-full" disabled={busy} onClick={() => submit(text)}><KeyRound className="w-4 h-4 me-2" />{t("activate")}</Button>}
        </div>
      </div>
    </div>
  );
}

/** Banner shown inside the app when expiry is near. */
export function LicenseBanner() {
  const { t } = useT(dict);
  const s = useLicense();
  if (!s.enforced || s.check.state !== "expiring") return null;
  return <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold">{t("banner", { n: s.check.daysLeft ?? 0 })}</div>;
}

export function FeatureLocked() {
  const { t } = useT(dict);
  return (
    <div className="max-w-md mx-auto glass-card rounded-2xl p-8 text-center mt-10">
      <ShieldAlert className="w-12 h-12 mx-auto text-destructive mb-3" />
      <p className="text-sm font-semibold">{t("locked")}</p>
    </div>
  );
}

/** Settings → License section. */
export function LicenseSection() {
  const { t, lang } = useT(dict);
  const s = useLicense();
  const p = s.check.payload;
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 font-bold"><ShieldCheck className="w-5 h-5" />{t("section")} — <span className="text-sm font-semibold">{t("s_" + s.check.state)}</span></div>
      {s.buildKind === "unlicensed-test" && <p className="text-xs font-extrabold text-red-600">UNLICENSED-TEST BUILD</p>}
      {p && (
        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">{t("customer")}</dt><dd>{p.customerName}</dd>
          <dt className="text-muted-foreground">{t("licenseId")}</dt><dd dir="ltr" className="font-mono text-xs">{p.licenseId}</dd>
          <dt className="text-muted-foreground">{t("issued")}</dt><dd>{new Date(p.issuedAt).toLocaleDateString(lang === "ar" ? "fr-MA" : lang)}</dd>
          <dt className="text-muted-foreground">{t("expires")}</dt>
          <dd>{s.check.effectiveExpiresAt == null ? t("permanent") : `${new Date(s.check.effectiveExpiresAt).toLocaleDateString(lang === "ar" ? "fr-MA" : lang)} (${s.check.daysLeft} ${t("daysLeft")})`}</dd>
          <dt className="text-muted-foreground">{t("modules")}</dt><dd className="text-xs">{s.check.features.join(" · ")}</dd>
          <dt className="text-muted-foreground">{t("lastOnline")}</dt><dd>{s.lastOnlineOk ? new Date(s.lastOnlineOk).toLocaleString(lang === "ar" ? "fr-MA" : lang) : "—"}</dd>
        </dl>
      )}
      <div><label className="text-xs text-muted-foreground">{t("deviceCode")}</label><code dir="ltr" className="block rounded-lg bg-muted px-3 py-2 text-sm font-mono select-all">{s.deviceCode}</code></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); const r = await refreshFeed(); setBusy(false); toast(r === "ok" ? t("checkOk") : r === "offline" ? t("checkOffline") : t("checkNone")); }}><RefreshCw className="w-4 h-4 me-2" />{t("verify")}</Button>
        <input ref={file} type="file" hidden accept=".json,.lic,.trackit,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const r = await importLicense(await f.text()); r === "ok" ? toast.success(t("ok")) : toast.error(t("s_" + r)); e.target.value = ""; }} />
        <Button variant="outline" onClick={() => file.current?.click()}><Upload className="w-4 h-4 me-2" />{t("replace")}</Button>
      </div>
    </div>
  );
}
