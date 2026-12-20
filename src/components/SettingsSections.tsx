import { useEffect, useRef, useState } from "react";
import { confirmAction } from "@/lib/platform";
import { db, ensureSettings } from "@/lib/db";
import { fileToBase64 } from "@/lib/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Download, Upload, DatabaseBackup, ImagePlus, Save, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { factoryReset } from "@/lib/factory-reset";
import { downloadBackup, restoreBackup, lastBackupAt } from "@/lib/backup";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/settings";

/** Company identity form (name, logo, contact, footer note) with its own save button. */
export function CompanySection() {
  const { t } = useT(dict);
  const [companyName, setCompanyName] = useState("");
  const [logo, setLogo] = useState<string | undefined>();
  const [id, setId] = useState<number | undefined>();
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [email, setEmail] = useState("");
  const [ice, setIce] = useState("");
  const [footerNote, setFooterNote] = useState("");

  useEffect(() => {
    (async () => {
      const s = await ensureSettings();
      setId(s.id);
      setCompanyName(s.companyName);
      setLogo(s.logo);
      setPhone(s.phone || "");
      setAddress(s.address || "");
      setEmail(s.email || "");
      setIce(s.ice || "");
      setFooterNote(s.footerNote || "");
    })();
  }, []);

  const onLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setLogo(await fileToBase64(f, 400, 1));
  };

  const save = async () => {
    if (!id) return;
    await db.settings.update(id, { companyName, logo, phone, address, email, ice, footerNote });
    toast.success(t("saved"));
  };

  return (
    <div className="space-y-4">
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-sm">{t("companyInfo")}</h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">{t("companyLogo")}</p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <label className="cursor-pointer shrink-0">
                {logo ? (
                  <img src={logo} className="w-20 h-20 rounded-xl object-cover border border-border" alt="logo" />
                ) : (
                  <div className="w-20 h-20 rounded-xl border border-dashed border-border flex items-center justify-center hover:border-primary/40 transition-colors">
                    <ImagePlus className="w-7 h-7 text-muted-foreground" />
                  </div>
                )}
                <input type="file" accept="image/*" className="hidden" onChange={onLogo} />
              </label>
              <div className="min-w-0">
                <p className="font-medium text-sm">{t("companyLogo")}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{t("changeLogo")}</p>
              </div>
            </div>

            <div>
              <Label>{t("companyName")}</Label>
              <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="h-11" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>{t("phone")}</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11" placeholder="06 ..." />
              </div>
              <div>
                <Label>{t("email")}</Label>
                <Input value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
              </div>
            </div>

            <div>
              <Label>{t("address")}</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} className="h-11" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>{t("taxId")}</Label>
                <Input value={ice} onChange={(e) => setIce(e.target.value)} className="h-11" />
              </div>
              <div>
                <Label>{t("footerNote")}</Label>
                <Input value={footerNote} onChange={(e) => setFooterNote(e.target.value)} className="h-11" placeholder={t("footerNotePlaceholder")} />
              </div>
            </div>
          </section>
      <Button variant="hero" size="lg" onClick={save}>
        <Save className="w-4 h-4" /> {t("save")}
      </Button>
    </div>
  );
}

export function BackupCard() {
  const { t, lang } = useT(dict);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<number | null>(() => lastBackupAt());
  const fileRef = useRef<HTMLInputElement>(null);
  const makeBackup = async () => {
    setBusy(true);
    const id = toast.loading(t("creatingBackup"));
    try {
      await downloadBackup();
      setLast(lastBackupAt());
      toast.success(t("backupCreated"), { id });
    } catch (e: any) {
      toast.error(e?.message || t("genericError"), { id });
    } finally {
      setBusy(false);
    }
  };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!(await confirmAction(t("confirmRestore")))) return;
    try {
      await restoreBackup(f);
      toast.success(t("restored"));
    } catch (err: any) {
      toast.error(err?.message || t("invalidFile"));
    }
  };
  const when = last ? new Date(last).toLocaleString(lang === "ar" ? "ar-MA-u-nu-latn" : lang === "fr" ? "fr-FR" : "en-GB") : "";
  return (
    <section className="surface p-5 space-y-4">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary inline-flex items-center justify-center"><DatabaseBackup className="w-4 h-4" /></span>
        <div>
          <h2 className="font-semibold text-sm">{t("backupTitle")}</h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">{last ? t("lastBackup", { date: when }) : t("noBackupYet")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="hero" onClick={makeBackup} disabled={busy}><Download className="w-4 h-4" />{t("createDownloadBackup")}</Button>
        <Button variant="secondary" onClick={() => fileRef.current?.click()}><Upload className="w-4 h-4" />{t("restoreFromFile")}</Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
      </div>
    </section>
  );
}

const RESET_TXT = {
  ar: { sure: "هل أنت متأكد؟ سيتم مسح كل البيانات نهائياً.", yes: "نعم، صفّر التطبيق", no: "إلغاء" },
  fr: { sure: "Êtes-vous sûr ? Toutes les données seront effacées définitivement.", yes: "Oui, réinitialiser", no: "Annuler" },
  en: { sure: "Are you sure? All data will be erased permanently.", yes: "Yes, reset the app", no: "Cancel" },
};

export function FactoryResetCard() {
  const { t, lang } = useT(dict);
  const rt = RESET_TXT[lang as keyof typeof RESET_TXT] || RESET_TXT.en;
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [keepAdmin, setKeepAdmin] = useState(true);
  const run = async () => {
    setBusy(true);
    try {
      await factoryReset({ keepAdmin });
      toast.success(t("resetDone"));
      setTimeout(() => window.location.reload(), 700);
    } catch (e: any) {
      toast.error(e.message || t("resetFailed"));
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl p-5 space-y-4 border border-destructive/40 bg-card">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-5 h-5 text-destructive" />
        <div>
          <h2 className="font-medium text-base text-destructive">{t("factoryResetTitle")}</h2>
          <p className="text-xs text-muted-foreground">{t("factoryResetSubtitle")}</p>
        </div>
      </div>
      <p className="text-xs">{t("factoryResetList")}</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={keepAdmin} onChange={(e) => setKeepAdmin(e.target.checked)} className="w-4 h-4" />
        {t("keepAdmin")}
      </label>
      {!armed ? (
        <Button variant="destructive" size="lg" className="w-full" onClick={() => setArmed(true)}>
          <AlertTriangle className="w-4 h-4" /> {t("resetApp")}
        </Button>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-medium text-destructive">{rt.sure}</p>
          <div className="flex gap-2">
            <Button variant="destructive" className="flex-1" onClick={run} disabled={busy}>{busy ? t("resetting") : rt.yes}</Button>
            <Button variant="secondary" onClick={() => setArmed(false)} disabled={busy}>{rt.no}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
