import { useCallback, useEffect, useMemo, useState } from "react";
import { api, AppState } from "./api";
import { I18nCtx, Lang, makeI18n, useI18n } from "./i18n";
import { CopyBtn, Field, UiProvider, useUi } from "./ui";
import { BackupPage, SettingsPage, FeedPage, AuditPage, DevicesPage } from "./pages2";
import { CustomersPage, DashboardPage, LicensesPage } from "./pages1";

type Page = "dashboard" | "customers" | "licenses" | "devices" | "feed" | "audit" | "backup" | "settings";
const NAV: [Page, string][] = [["dashboard", "▦"], ["customers", "☺"], ["licenses", "✎"], ["devices", "▣"], ["feed", "⇪"], ["audit", "☰"], ["backup", "⛁"], ["settings", "⚙"]];

export default function App() {
  const [lang, setLang] = useState<Lang>(() => { try { return (localStorage.getItem("tm-lang") as Lang) || "ar"; } catch { return "ar"; } });
  const i18n = useMemo(() => makeI18n(lang, (l) => { setLang(l); try { localStorage.setItem("tm-lang", l); } catch { /* ignore */ } }), [lang]);
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = i18n.dir; }, [lang, i18n.dir]);
  return <I18nCtx.Provider value={i18n}><UiProvider><Root /></UiProvider></I18nCtx.Provider>;
}

function Root() {
  const [st, setSt] = useState<AppState | null>(null);
  const refresh = useCallback(async () => { try { setSt(await api.state()); } catch { /* backend unreachable */ } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const onLocked = () => void refresh();
    window.addEventListener("tm-locked", onLocked);
    const iv = setInterval(() => void refresh(), 15_000); // picks up the backend's inactivity auto-lock
    return () => { window.removeEventListener("tm-locked", onLocked); clearInterval(iv); };
  }, [refresh]);
  if (!st) return <div className="center muted">…</div>;
  if (!st.initialized) return <Setup onDone={refresh} />;
  if (!st.unlocked) return <Unlock st={st} onDone={refresh} />;
  return <Shell st={st} onLock={refresh} />;
}

function LangBtn() { const { lang, setLang, t } = useI18n(); return <button onClick={() => setLang(lang === "ar" ? "fr" : "ar")} data-testid="lang">{t("lang")}</button>; }

function Brand() { const { t } = useI18n(); return <div className="brand"><div className="logo">M</div><div><b>{t("appName")}</b><small>{t("appSub")}</small></div></div>; }

function Setup({ onDone }: { onDone: () => void }) {
  const { t, err } = useI18n();
  const { toast } = useUi();
  const [tab, setTab] = useState<"create" | "restore">("create");
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [ack, setAck] = useState(false);
  const [file, setFile] = useState<string | null>(null); const [bpw, setBpw] = useState(""); const [npw, setNpw] = useState(""); const [busy, setBusy] = useState(false);
  const create = async () => {
    if (pw !== pw2) return toast(t("pwMismatch"), "err");
    setBusy(true);
    try { await api.setup(pw); onDone(); } catch (e) { toast(err(e), "err"); } finally { setBusy(false); }
  };
  const restore = async () => {
    if (!file) return;
    setBusy(true);
    try { await api.backupRestore(file, bpw, npw); onDone(); } catch (e) { toast(err(e), "err"); } finally { setBusy(false); }
  };
  return (
    <div className="center"><div className="auth" data-testid="setup">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}><div className="row"><div className="logo">M</div><b style={{ fontSize: 18 }}>{t("appName")}</b></div><LangBtn /></div>
      <div className="tabs">
        <button className={tab === "create" ? "on" : ""} onClick={() => setTab("create")} data-testid="tab-create">{t("tabCreate")}</button>
        <button className={tab === "restore" ? "on" : ""} onClick={() => setTab("restore")} data-testid="tab-restore">{t("tabRestore")}</button>
      </div>
      <div className="card">
        {tab === "create" ? (<>
          <h3 style={{ marginTop: 0 }}>{t("setupTitle")}</h3>
          <div className="warnbox">{t("setupWarn")}</div>
          <Field label={t("ownerPassword")} hint={t("pwHint")}><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" data-testid="pw" /></Field>
          <Field label={t("confirmPassword")}><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" data-testid="pw2" /></Field>
          <label className="row" style={{ marginBottom: 14 }}><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="ack" /> <span>{t("ackBackup")}</span></label>
          <button className="primary" disabled={busy || !ack || !pw || !pw2} onClick={create} data-testid="generate">{t("generate")}</button>
        </>) : (<>
          <h3 style={{ marginTop: 0 }}>{t("restoreTitle")}</h3>
          <p className="muted">{t("restoreHelp")}</p>
          <div className="row" style={{ marginBottom: 12 }}>
            <button onClick={async () => setFile(await api.openPath("tkmbackup"))} data-testid="choose-backup">{t("chooseFile")}</button>
            <span className="mono muted">{file ?? ""}</span>
          </div>
          <Field label={t("backupPassword")}><input type="password" value={bpw} onChange={(e) => setBpw(e.target.value)} data-testid="bpw" /></Field>
          <Field label={t("newOwnerPassword")} hint={t("pwHint")}><input type="password" value={npw} onChange={(e) => setNpw(e.target.value)} autoComplete="new-password" data-testid="npw" /></Field>
          <button className="primary" disabled={busy || !file || !bpw || !npw} onClick={restore} data-testid="restore">{t("restoreBtn")}</button>
        </>)}
      </div>
    </div></div>
  );
}

function Unlock({ st, onDone }: { st: AppState; onDone: () => void }) {
  const { t, err } = useI18n();
  const { toast } = useUi();
  const [pw, setPw] = useState(""); const [msg, setMsg] = useState(""); const [unreadable, setUnreadable] = useState(false);
  const submit = async () => {
    try { await api.unlock(pw); setPw(""); onDone(); }
    catch (e) { setMsg(err(e)); setUnreadable((e as { code?: string }).code === "storage_unreadable"); toast(err(e), "err"); onDone(); }
  };
  const wait = st.lockedOutUntil ? Math.max(0, Math.ceil((st.lockedOutUntil - Date.now()) / 1000)) : 0;
  return (
    <div className="center"><div className="auth" data-testid="unlock">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}><div className="row"><div className="logo">M</div><b style={{ fontSize: 18 }}>{t("appName")}</b></div><LangBtn /></div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>{t("unlockTitle")}</h3>
        <Field label={t("ownerPassword")}><input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && pw && submit()} data-testid="pw" /></Field>
        {wait > 0 && <div className="warnbox">{t("lockedOut", { n: wait })}</div>}
        {unreadable && <div className="warnbox" data-testid="unreadable">{t("storageUnreadable")}</div>}
        {msg && !unreadable && <p style={{ color: "var(--danger)" }} data-testid="unlock-err">{msg}</p>}
        <button className="primary" disabled={!pw} onClick={submit} data-testid="unlock-btn">{t("unlock")}</button>
        <hr className="sep" />
        <small className="muted">{t("protectedBy")}: {st.protector}</small>
        {st.publicKey && <div style={{ marginTop: 6 }}><small className="muted">{t("publicKey")}:</small><div className="mono muted" style={{ fontSize: 11 }}>{st.publicKey}</div></div>}
      </div>
    </div></div>
  );
}

function Shell({ st, onLock }: { st: AppState; onLock: () => void }) {
  const { t } = useI18n();
  const [page, setPage] = useState<Page>("dashboard");
  const go = (p: Page) => setPage(p);
  return (
    <div className="app">
      <aside className="side">
        <Brand />
        {NAV.map(([p, ic]) => <button key={p} className={"nav" + (page === p ? " on" : "")} onClick={() => go(p)} data-testid={"nav-" + p}><span aria-hidden>{ic}</span><span className="lbl">{t("nav_" + p)}</span></button>)}
        <div className="spacer" />
        <div className="lbl" style={{ fontSize: 11, padding: "0 8px" }}>{t("publicKey")}<div className="mono" style={{ opacity: .7 }}>{(st.publicKey ?? "").slice(0, 16)}…</div></div>
      </aside>
      <section className="main">
        <header className="top">
          <h2>{t("nav_" + page)}</h2>
          {st.publicKey && <CopyBtn text={st.publicKey} label={t("publicKey")} />}
          <LangBtn />
          <button onClick={async () => { await api.lock(); onLock(); }} data-testid="lock">🔒 {t("lock")}</button>
        </header>
        <main className="content" data-testid={"page-" + page}>
          {page === "dashboard" && <DashboardPage go={go} />}
          {page === "customers" && <CustomersPage />}
          {page === "licenses" && <LicensesPage />}
          {page === "devices" && <DevicesPage />}
          {page === "feed" && <FeedPage />}
          {page === "audit" && <AuditPage />}
          {page === "backup" && <BackupPage />}
          {page === "settings" && <SettingsPage st={st} />}
        </main>
      </section>
    </div>
  );
}
