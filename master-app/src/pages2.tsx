import { useState } from "react";
import { api, AppState, AuditEntry, BackupInfo, DeviceRow } from "./api";
import { fmtDT, useI18n } from "./i18n";
import { Badge, CopyBtn, Empty, Field, useUi } from "./ui";
import { useLoad } from "./pages1";

/* -------------------------------------------------------------------- devices */
export function DevicesPage() {
  const { t, date } = useI18n();
  const [list] = useLoad<DeviceRow[]>(() => api.devices());
  const [q, setQ] = useState("");
  const rows = (list ?? []).filter((d) => !q || (d.code + d.customerName + d.licenseId).toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <p className="muted">{t("dev_note")}</p>
      <div className="bar"><input className="grow" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="dev-search" /></div>
      {rows.length === 0 ? <Empty text={t("dev_empty")} /> : (
        <table data-testid="dev-table"><thead><tr><th>{t("dev_code")}</th><th>{t("lic_customer")}</th><th>{t("lic_id")}</th><th>{t("lic_status")}</th><th>{t("lic_expires")}</th><th>{t("dev_bound")}</th><th>{t("dev_lastEvent")}</th></tr></thead>
          <tbody>{rows.map((d) => <tr key={d.licenseId + d.code}><td className="mono">{d.code}</td><td>{d.customerName}</td><td className="mono">{d.licenseId}</td><td><Badge s={d.effective} /></td><td>{d.expiresAt == null ? t("permanent") : date(d.expiresAt)}</td><td>{d.hardwareBound ? "🔒" : "—"}</td><td>{d.lastEvent} · {new Date(d.lastEventAt).toLocaleDateString()}</td></tr>)}</tbody></table>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------- feed */
export function FeedPage() {
  const { t, err } = useI18n();
  const { toast } = useUi();
  const [s, reload] = useLoad(() => api.settings());
  const [preview, setPreview] = useState<string | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const exp = async () => {
    try {
      const p = await api.savePath("feed.json", "json");
      if (!p) return toast(t("cancelled"));
      const n = await api.saveFeed(p); setPath(p); toast(`${t("feed_exported")} ${n}`); void reload();
    } catch (e) { toast(err(e), "err"); }
  };
  const prev = async () => {
    try { const d = await api.feedBuild(); setPreview(JSON.stringify(JSON.parse(d.payload), null, 2)); } catch (e) { toast(err(e), "err"); }
  };
  return (
    <div>
      <div className="card"><p style={{ marginTop: 0 }}>{t("feed_help")}</p><div className="warnbox">{t("feed_limit")}</div>
        <div className="row"><button className="primary" onClick={exp} data-testid="feed-export">{t("feed_export")}</button><button onClick={prev} data-testid="feed-preview">{t("feed_preview")}</button></div>
        <p className="muted" data-testid="feed-last">{t("feed_last")}: {s?.lastFeedExportAt ? fmtDT(s.lastFeedExportAt) : t("dash_never")}{path ? ` — ${path}` : ""}</p>
        <p className="muted">{t("feed_publishHow")}</p>
        {s?.defaultFeedUrl && <p className="mono">{s.defaultFeedUrl}</p>}
      </div>
      {preview && <div style={{ marginTop: 16 }}><div className="pre" data-testid="feed-json">{preview}</div></div>}
    </div>
  );
}

/* ---------------------------------------------------------------------- audit */
export function AuditPage() {
  const { t, err } = useI18n();
  const { toast } = useUi();
  const [list] = useLoad<AuditEntry[]>(() => api.auditList(1000));
  const [q, setQ] = useState(""); const [verdict, setVerdict] = useState<string | null>(null); const [bad, setBad] = useState(false);
  const verify = async () => {
    try { const v = await api.auditVerify(); setBad(!v.ok); setVerdict(v.ok ? `${t("aud_ok")} ${v.entries}` : `${t("aud_bad")} ${v.badAt}`); } catch (e) { toast(err(e), "err"); }
  };
  const rows = (list ?? []).filter((e) => !q || (e.action + JSON.stringify(e.data)).toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="bar"><input className="grow" placeholder={t("aud_filter")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="aud-filter" /><button onClick={verify} data-testid="aud-verify">{t("aud_verify")}</button></div>
      {verdict && <div className={bad ? "warnbox" : "banner"} data-testid="aud-verdict" data-ok={String(!bad)}>{verdict}</div>}
      {rows.length === 0 ? <Empty text={t("aud_empty")} /> : (
        <table data-testid="aud-table"><thead><tr><th>#</th><th>{t("aud_time")}</th><th>{t("aud_action")}</th><th>{t("aud_details")}</th></tr></thead>
          <tbody>{rows.map((e) => <tr key={e.n}><td>{e.n}</td><td>{fmtDT(e.ts)}</td><td className="mono">{e.action}</td><td className="mono" style={{ fontSize: 12 }}>{JSON.stringify(e.data)}</td></tr>)}</tbody></table>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------- backup */
export function BackupPage() {
  const { t, err } = useI18n();
  const { toast } = useUi();
  const [s, reload] = useLoad(() => api.settings());
  const [opw, setOpw] = useState(""); const [bpw, setBpw] = useState(""); const [done, setDone] = useState<string | null>(null);
  const [tpw, setTpw] = useState(""); const [info, setInfo] = useState<BackupInfo | null>(null); const [tfile, setTfile] = useState<string | null>(null);
  const create = async () => {
    try {
      const p = await api.savePath(`trackit-master-${new Date().toISOString().slice(0, 10)}.tkmbackup`, "tkmbackup");
      if (!p) return toast(t("cancelled"));
      await api.backupSave(p, opw, bpw); setDone(p); setOpw(""); setBpw(""); toast(t("bk_done")); void reload();
    } catch (e) { toast(err(e), "err"); }
  };
  const test = async () => {
    try {
      const p = await api.openPath("tkmbackup"); if (!p) return toast(t("cancelled"));
      setTfile(p); setInfo(await api.backupVerify(p, tpw));
    } catch (e) { setInfo(null); toast(err(e), "err"); }
  };
  return (
    <div className="grid2">
      <div className="card">
        <h4>{t("bk_create")}</h4>
        <p className="muted">{t("bk_help")}</p>
        <p data-testid="bk-last">{t("bk_last")}: <b>{s?.lastBackupAt ? fmtDT(s.lastBackupAt) : t("dash_never")}</b></p>
        <Field label={t("bk_ownerPw")}><input type="password" value={opw} onChange={(e) => setOpw(e.target.value)} data-testid="bk-owner" autoComplete="off" /></Field>
        <Field label={t("bk_backupPw")} hint={t("pwHint")}><input type="password" value={bpw} onChange={(e) => setBpw(e.target.value)} data-testid="bk-pw" autoComplete="new-password" /></Field>
        <button className="primary" disabled={!opw || !bpw} onClick={create} data-testid="bk-create">{t("bk_create_btn")}</button>
        {done && <p className="mono muted" data-testid="bk-done">{t("bk_done")} {done}</p>}
      </div>
      <div className="card">
        <h4>{t("bk_test")}</h4>
        <Field label={t("backupPassword")}><input type="password" value={tpw} onChange={(e) => setTpw(e.target.value)} data-testid="bk-test-pw" /></Field>
        <button disabled={!tpw} onClick={test} data-testid="bk-test">{t("bk_test_btn")}</button>
        {info && (
          <div style={{ marginTop: 12 }} data-testid="bk-info">
            <div className={info.matchesCurrentKey === false ? "warnbox" : "banner"}>{t("bk_test_ok")} — {info.matchesCurrentKey ? t("bk_matches") : info.matchesCurrentKey === false ? t("bk_differs") : ""}</div>
            <dl className="kv"><dt>{t("publicKey")}</dt><dd className="mono">{info.publicKey}</dd><dt>{t("cust_created")}</dt><dd>{fmtDT(info.createdAt)}</dd><dt>{t("nav_customers")}</dt><dd>{info.customers}</dd><dt>{t("nav_licenses")}</dt><dd>{info.licenses}</dd></dl>
            <small className="mono muted">{tfile}</small>
          </div>
        )}
        <hr className="sep" />
        <h4>{t("bk_recovery")}</h4>
        <ol className="steps"><li>{t("bk_recovery1")}</li><li>{t("bk_recovery2")}</li><li>{t("bk_recovery3")}</li><li>{t("bk_recovery4")}</li></ol>
        <p className="muted">{t("bk_pubkeyNote")}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- settings */
export function SettingsPage({ st }: { st: AppState }) {
  const { t, err } = useI18n();
  const { toast } = useUi();
  const [s, reload] = useLoad(() => api.settings());
  const [url, setUrl] = useState<string | null>(null); const [lock, setLock] = useState<number | null>(null);
  const [oldPw, setOldPw] = useState(""); const [newPw, setNewPw] = useState("");
  const saveSettings = async () => {
    try { await api.settingsSet(url ?? s?.defaultFeedUrl ?? "", lock ?? s?.autoLockMinutes ?? 10); toast(t("saved")); void reload(); } catch (e) { toast(err(e), "err"); }
  };
  const changePw = async () => {
    try { await api.changePassword(oldPw, newPw); setOldPw(""); setNewPw(""); toast(t("set_pwChanged")); } catch (e) { toast(err(e), "err"); }
  };
  return (
    <div className="grid2">
      <div className="card">
        <h4>{t("set_security")}</h4>
        <Field label={t("set_autoLock")}><input type="number" min={1} max={240} value={lock ?? s?.autoLockMinutes ?? 10} onChange={(e) => setLock(Number(e.target.value))} data-testid="set-lock" /></Field>
        <Field label={t("feed_defaultUrl")}><input className="mono" value={url ?? s?.defaultFeedUrl ?? ""} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/feed.json" data-testid="set-feed" /></Field>
        <button className="primary" onClick={saveSettings} data-testid="set-save">{t("save")}</button>
        <hr className="sep" />
        <h4>{t("set_changePw")}</h4>
        <Field label={t("set_oldPw")}><input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} data-testid="old-pw" /></Field>
        <Field label={t("set_newPw")} hint={t("pwHint")}><input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} data-testid="new-pw" /></Field>
        <button disabled={!oldPw || !newPw} onClick={changePw} data-testid="pw-change">{t("set_changePw")}</button>
      </div>
      <div className="card">
        <h4>{t("set_pubkey")}</h4>
        <div className="pre" data-testid="pubkey">{st.publicKey}</div>
        <div style={{ marginTop: 8 }}><CopyBtn text={st.publicKey ?? ""} /></div>
        <hr className="sep" />
        <h4>{t("set_protection")}</h4>
        <p className="mono" data-testid="protector">{st.protector}</p>
        {!st.protector.toLowerCase().includes("dpapi") && <div className="warnbox">{t("set_devProt")}</div>}
      </div>
    </div>
  );
}
