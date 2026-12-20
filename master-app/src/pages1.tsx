import { useCallback, useEffect, useState } from "react";
import { api, Customer, Dashboard, FEATURES, License, LicenseOut } from "./api";
import { fmtDT, useI18n } from "./i18n";
import { Badge, CopyBtn, Empty, Field, Modal, useUi } from "./ui";

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const { err } = useI18n();
  const { toast } = useUi();
  const [data, setData] = useState<T | null>(null);
  const reload = useCallback(async () => { try { setData(await fn()); } catch (e) { if ((e as { code?: string }).code !== "locked") toast(err(e), "err"); } }, // eslint-disable-line react-hooks/exhaustive-deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    deps);
  useEffect(() => { void reload(); }, [reload]);
  return [data, reload] as const;
}

/* ------------------------------------------------------------------ dashboard */
export function DashboardPage({ go }: { go: (p: "backup" | "licenses") => void }) {
  const { t, date } = useI18n();
  const [d] = useLoad<Dashboard>(() => api.dashboard());
  if (!d) return <Empty text={t("loading")} />;
  const S = ({ k, v, c }: { k: string; v: number; c?: string }) => <div className={"card stat " + (c ?? "")} data-testid={"stat-" + k}><b>{v}</b><span>{t("dash_" + k)}</span></div>;
  return (
    <div>
      {!d.lastBackupAt && <div className="banner" data-testid="no-backup"><span style={{ flex: 1 }}>⚠ {t("noBackupBanner")}</span><button className="primary" onClick={() => go("backup")}>{t("goBackup")}</button></div>}
      <div className="cards">
        <S k="customers" v={d.customers} /><S k="licenses" v={d.licenses} /><S k="active" v={d.active} c="good" /><S k="expiring" v={d.expiring} c="warn" />
        <S k="expired" v={d.expired} c="bad" /><S k="suspended" v={d.suspended} /><S k="revoked" v={d.revoked} c="bad" /><S k="devices" v={d.devices} />
      </div>
      <div className="grid2">
        <div className="card"><h4>{t("dash_soon")}</h4>
          {d.expiringSoon.length === 0 ? <p className="muted">{t("dash_noneSoon")}</p> : (
            <table><tbody>{d.expiringSoon.map((l) => <tr key={l.licenseId}><td>{l.customerName}</td><td className="mono">{l.licenseId}</td><td>{date(l.expiresAt)}</td></tr>)}</tbody></table>
          )}
        </div>
        <div className="card"><h4>{t("dash_recent")}</h4>
          {d.recent.length === 0 ? <p className="muted">{t("aud_empty")}</p> : <table><tbody>{d.recent.map((e) => <tr key={e.n}><td>{fmtDT(e.ts)}</td><td className="mono">{e.action}</td></tr>)}</tbody></table>}
          <hr className="sep" />
          <div className="muted">{t("dash_lastBackup")}: {d.lastBackupAt ? fmtDT(d.lastBackupAt) : t("dash_never")}</div>
          <div className="muted">{t("dash_lastFeed")}: {d.lastFeedExportAt ? fmtDT(d.lastFeedExportAt) : t("dash_never")}</div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ customers */
export function CustomersPage() {
  const { t, date, err } = useI18n();
  const { toast, confirm } = useUi();
  const [list, reload] = useLoad<Customer[]>(() => api.customers());
  const [lic] = useLoad<License[]>(() => api.licenses());
  const [edit, setEdit] = useState<Partial<Customer> | null>(null);
  const [q, setQ] = useState("");
  const save = async () => {
    if (!edit) return;
    try {
      const f = { name: edit.name ?? "", phone: edit.phone ?? "", email: edit.email ?? "", notes: edit.notes ?? "" };
      if (edit.id) await api.customerUpdate({ id: edit.id, ...f }); else await api.customerAdd(f);
      setEdit(null); toast(t("saved")); void reload();
    } catch (e) { toast(err(e), "err"); }
  };
  const del = async (c: Customer) => {
    if (!(await confirm(t("cust_deleteQ") + " " + c.name))) return;
    try { await api.customerDelete(c.id); toast(t("saved")); void reload(); } catch (e) { toast(err(e), "err"); }
  };
  const rows = (list ?? []).filter((c) => !q || (c.name + c.phone + c.email).toLowerCase().includes(q.toLowerCase()));
  const count = (id: string) => (lic ?? []).filter((l) => l.customerId === id).length;
  return (
    <div>
      <div className="bar"><input className="grow" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="cust-search" /><button className="primary" onClick={() => setEdit({})} data-testid="cust-new">＋ {t("cust_new")}</button></div>
      {rows.length === 0 ? <Empty text={t("cust_empty")} /> : (
        <table data-testid="cust-table"><thead><tr><th>{t("cust_name")}</th><th>{t("cust_phone")}</th><th>{t("cust_email")}</th><th>{t("cust_licenses")}</th><th>{t("cust_created")}</th><th>{t("actions")}</th></tr></thead>
          <tbody>{rows.map((c) => <tr key={c.id}><td><b>{c.name}</b><div className="muted mono" style={{ fontSize: 11 }}>{c.id}</div></td><td>{c.phone}</td><td>{c.email}</td><td>{count(c.id)}</td><td>{date(c.createdAt)}</td>
            <td><div className="row"><button onClick={() => setEdit(c)}>{t("edit")}</button><button onClick={() => del(c)} data-testid={"cust-del-" + c.name}>{t("delete")}</button></div></td></tr>)}</tbody></table>
      )}
      {edit && (
        <Modal title={edit.id ? t("cust_edit") : t("cust_new")} onClose={() => setEdit(null)} testid="cust-modal">
          <Field label={t("cust_name")}><input value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-testid="c-name" autoFocus /></Field>
          <Field label={t("cust_phone")}><input value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} data-testid="c-phone" /></Field>
          <Field label={t("cust_email")}><input value={edit.email ?? ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
          <Field label={t("cust_notes")}><textarea rows={3} value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          <div className="row end"><button onClick={() => setEdit(null)}>{t("cancel")}</button><button className="primary" onClick={save} data-testid="c-save">{t("save")}</button></div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ licenses */
const endOfDayUtc = (d: string) => new Date(d + "T23:59:59Z").getTime();

function DurationPicker({ value, onChange, testid }: { value: string; onChange: (v: string) => void; testid: string }) {
  const { t } = useI18n();
  const presets = t("lic_durPresets").split("|").map((x) => x.split(":") as [string, string]);
  const kind = value.startsWith("days:") ? "days" : value.startsWith("until:") ? "until" : value;
  return (
    <div className="row">
      <select value={kind} onChange={(e) => { const k = e.target.value; onChange(k === "days" ? "days:30" : k === "until" ? "until:" + endOfDayUtc(new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)) : k); }} data-testid={testid} style={{ width: "auto", flex: 1 }}>
        {presets.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {kind === "days" && <input type="number" min={1} max={36500} style={{ width: 110 }} value={value.slice(5)} onChange={(e) => onChange("days:" + e.target.value)} aria-label={t("lic_customDays")} data-testid={testid + "-days"} />}
      {kind === "until" && <input type="date" style={{ width: 170 }} value={new Date(Number(value.slice(6)) || Date.now()).toISOString().slice(0, 10)} onChange={(e) => e.target.value && onChange("until:" + endOfDayUtc(e.target.value))} aria-label={t("lic_untilDate")} data-testid={testid + "-date"} />}
    </div>
  );
}

function FeatureChecks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return <div className="feats">{FEATURES.map((f) => <label key={f}><input type="checkbox" checked={value.includes(f)} onChange={(e) => onChange(e.target.checked ? [...value, f] : value.filter((x) => x !== f))} data-testid={"feat-" + f} />{f}</label>)}</div>;
}

export function LicensesPage() {
  const { t, date } = useI18n();
  const [status, setStatus] = useState(""); const [q, setQ] = useState("");
  const [list, reload] = useLoad<License[]>(() => api.licenses(status, q), [status, q]);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [issued, setIssued] = useState<LicenseOut | null>(null);
  return (
    <div>
      <div className="bar">
        <input className="grow" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="lic-search" />
        <select style={{ width: 180 }} value={status} onChange={(e) => setStatus(e.target.value)} data-testid="lic-filter">
          <option value="">{t("all")}</option>{["active", "expiring", "expired", "suspended", "revoked"].map((s) => <option key={s} value={s}>{t("st_" + s)}</option>)}
        </select>
        <button className="primary" onClick={() => setCreating(true)} data-testid="lic-new">＋ {t("lic_new")}</button>
      </div>
      {!list || list.length === 0 ? <Empty text={t("lic_empty")} /> : (
        <table data-testid="lic-table"><thead><tr><th>{t("lic_id")}</th><th>{t("lic_customer")}</th><th>{t("lic_status")}</th><th>{t("lic_expires")}</th><th>{t("lic_devices")}</th><th>{t("lic_seq")}</th></tr></thead>
          <tbody>{list.map((l) => <tr key={l.licenseId} className="click" onClick={() => setOpen(l.licenseId)} data-testid={"lic-row-" + l.licenseId}>
            <td className="mono">{l.licenseId}</td><td>{l.customerName}</td><td><Badge s={l.effective} /></td><td>{l.expiresAt == null ? t("permanent") : date(l.expiresAt)}</td><td>{l.devices.length}/{l.maxDevices}</td><td>{l.seq}</td></tr>)}</tbody></table>
      )}
      {creating && <NewLicense onClose={() => setCreating(false)} onDone={(o) => { setCreating(false); setIssued(o); void reload(); }} />}
      {issued && <IssuedModal out={issued} onClose={() => setIssued(null)} />}
      {open && <LicenseDetail id={open} onClose={() => { setOpen(null); void reload(); }} />}
    </div>
  );
}

function NewLicense({ onClose, onDone }: { onClose: () => void; onDone: (o: LicenseOut) => void }) {
  const { t, err } = useI18n();
  const { toast } = useUi();
  const [customers] = useLoad<Customer[]>(() => api.customers());
  const [settings] = useLoad(() => api.settings());
  const [cid, setCid] = useState(""); const [duration, setDuration] = useState("annual");
  const [req, setReq] = useState(""); const [manual, setManual] = useState("");
  const [parsed, setParsed] = useState<{ code: string; parts: string[] } | null>(null);
  const [maxDev, setMaxDev] = useState(1); const [feats, setFeats] = useState<string[]>([...FEATURES]);
  const [feedUrl, setFeedUrl] = useState<string | null>(null); const [online, setOnline] = useState(""); const [grace, setGrace] = useState(30);
  const url = feedUrl ?? settings?.defaultFeedUrl ?? "";
  const parse = async () => { try { setParsed(await api.requestCode(req)); setManual(""); } catch (e) { setParsed(null); toast(err(e), "err"); } };
  const submit = async () => {
    const code = parsed?.code ?? manual.trim();
    try {
      const out = await api.issue({ customerId: cid, duration, devices: [code], maxDevices: maxDev, features: feats, feedUrl: url, onlineCheckDays: online ? Number(online) : null, graceDays: grace, hw: parsed ? { [parsed.code]: parsed.parts } : null });
      onDone(out);
    } catch (e) { toast(err(e), "err"); }
  };
  return (
    <Modal title={t("lic_new")} onClose={onClose} wide testid="lic-new-modal">
      <div className="grid2">
        <div>
          <Field label={t("lic_customer")}><select value={cid} onChange={(e) => setCid(e.target.value)} data-testid="n-customer"><option value="">{t("lic_pickCustomer")}</option>{(customers ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label={t("lic_duration")}><DurationPicker value={duration} onChange={setDuration} testid="n-duration" /></Field>
          <Field label={t("lic_requestCode")}>
            <textarea rows={3} className="mono" value={req} onChange={(e) => { setReq(e.target.value); setParsed(null); }} data-testid="n-req" />
            <div className="row"><button onClick={parse} disabled={!req.trim()} data-testid="n-parse">{t("lic_parse")}</button>{parsed && <span className="mono" data-testid="n-parsed">✔ {parsed.code}</span>}</div>
          </Field>
          <Field label={t("lic_orManual")}><input className="mono" value={manual} disabled={!!parsed} onChange={(e) => setManual(e.target.value)} placeholder="TK-XXXX-XXXX-XXXX-XXXX-XXXX" data-testid="n-manual" /></Field>
          <div className="muted" data-testid="n-mode">{parsed ? t("lic_hwBound") : t("lic_codeOnly")}</div>
        </div>
        <div>
          <Field label={t("lic_maxDevices")}><input type="number" min={1} max={50} value={maxDev} onChange={(e) => setMaxDev(Number(e.target.value))} data-testid="n-max" /></Field>
          <Field label={t("lic_modules")}><FeatureChecks value={feats} onChange={setFeats} /></Field>
          <Field label={t("lic_feedUrl")}><input className="mono" value={url} onChange={(e) => setFeedUrl(e.target.value)} placeholder="https://…/feed.json" data-testid="n-feed" /></Field>
          <div className="row"><Field label={t("lic_onlineDays")}><input type="number" min={1} max={365} value={online} onChange={(e) => setOnline(e.target.value)} /></Field><Field label={t("lic_graceDays")}><input type="number" min={0} max={365} value={grace} onChange={(e) => setGrace(Number(e.target.value))} /></Field></div>
        </div>
      </div>
      <div className="row end"><button onClick={onClose}>{t("cancel")}</button><button className="primary" disabled={!cid || !(parsed || manual.trim())} onClick={submit} data-testid="n-issue">{t("lic_issue")}</button></div>
    </Modal>
  );
}

function ExportButtons({ id, compact }: { id: string; compact: string }) {
  const { t, err } = useI18n();
  const { toast } = useUi();
  const exp = async () => {
    try {
      const p = await api.savePath(`license-${id}.trackit.json`, "json");
      if (!p) return toast(t("cancelled"));
      await api.saveLicense(id, p, false); toast(t("fileSaved") + " " + p);
    } catch (e) { toast(err(e), "err"); }
  };
  return <div className="row"><button className="primary" onClick={exp} data-testid="export-license">{t("exportFile")}</button><CopyBtn text={compact} label={t("copyCompact")} /></div>;
}

function IssuedModal({ out, onClose }: { out: LicenseOut; onClose: () => void }) {
  const { t, date } = useI18n();
  const l = out.license;
  return (
    <Modal title={t("lic_issued_ok")} onClose={onClose} wide testid="issued-modal">
      <dl className="kv"><dt>{t("lic_id")}</dt><dd className="mono" data-testid="issued-id">{l.licenseId}</dd><dt>{t("lic_customer")}</dt><dd>{l.customerName}</dd><dt>{t("lic_expires")}</dt><dd>{l.expiresAt == null ? t("permanent") : date(l.expiresAt)}</dd><dt>{t("lic_devices")}</dt><dd className="mono">{l.devices.join(", ")}</dd></dl>
      <p>{t("lic_giveToCustomer")}</p>
      <div className="pre" data-testid="issued-compact">{out.compact}</div>
      <div style={{ marginTop: 12 }}><ExportButtons id={l.licenseId} compact={out.compact} /></div>
      <p className="muted">{t("lic_publishNote")}</p>
    </Modal>
  );
}

function LicenseDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, date, err } = useI18n();
  const { toast, confirm } = useUi();
  const [out, setOut] = useState<LicenseOut | null>(null);
  const [feats, setFeats] = useState<string[]>([]);
  const [renewDur, setRenewDur] = useState("annual");
  const [newDev, setNewDev] = useState(""); const [newReq, setNewReq] = useState(""); const [xfer, setXfer] = useState<string | null>(null);
  const [max, setMax] = useState(1);
  const apply = (o: LicenseOut) => { setOut(o); setFeats(o.license.features); setMax(o.license.maxDevices); };
  useEffect(() => { api.licenseGet(id).then(apply).catch((e) => toast(err(e), "err")); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!out) return <Modal title={t("lic_detail")} onClose={onClose}><Empty text={t("loading")} /></Modal>;
  const l = out.license;
  const run = async (fn: () => Promise<LicenseOut>, ask?: string) => {
    if (ask && !(await confirm(ask))) return;
    try { apply(await fn()); toast(t("saved")); } catch (e) { toast(err(e), "err"); }
  };
  // device code + optional hardware parts from a request code (preferred) or typed code
  const target = async (): Promise<{ code: string; parts: string[] | null }> => {
    if (newReq.trim()) { const r = await api.requestCode(newReq); return { code: r.code, parts: r.parts }; }
    return { code: newDev.trim(), parts: null };
  };
  const revoked = l.status === "revoked";
  return (
    <Modal title={`${t("lic_detail")} — ${l.licenseId}`} onClose={onClose} wide testid="lic-detail">
      <dl className="kv">
        <dt>{t("lic_customer")}</dt><dd>{l.customerName}</dd><dt>{t("lic_status")}</dt><dd><Badge s={l.effective} /></dd>
        <dt>{t("lic_issued")}</dt><dd>{date(l.issuedAt)}</dd><dt>{t("lic_expires")}</dt><dd data-testid="d-expires">{l.expiresAt == null ? t("permanent") : date(l.expiresAt)}</dd>
        <dt>{t("lic_seq")}</dt><dd data-testid="d-seq">{l.seq}</dd>
      </dl>
      <div className="row" style={{ marginBottom: 14 }}>
        {!revoked && l.status === "active" && <button onClick={() => run(() => api.suspend(id), t("lic_suspendQ"))} data-testid="d-suspend">{t("lic_suspend")}</button>}
        {!revoked && l.status === "suspended" && <button onClick={() => run(() => api.resume(id))} data-testid="d-resume">{t("lic_resume")}</button>}
        {!revoked && <button className="danger" onClick={() => run(() => api.revoke(id), t("lic_revokeQ"))} data-testid="d-revoke">{t("lic_revoke")}</button>}
        <ExportButtons id={id} compact={out.compact} />
      </div>
      {!revoked && (<>
        <hr className="sep" />
        <Field label={t("lic_renew")}><div className="row"><div style={{ flex: 1 }}><DurationPicker value={renewDur} onChange={setRenewDur} testid="d-renew-dur" /></div><button onClick={() => run(() => api.renew(id, renewDur))} data-testid="d-renew">{t("lic_renew")}</button></div></Field>
        <Field label={t("lic_features")}><FeatureChecks value={feats} onChange={setFeats} /><div><button onClick={() => run(() => api.setFeatures(id, feats))} data-testid="d-save-feats">{t("lic_saveFeatures")}</button></div></Field>
        <Field label={t("lic_maxDevices")}><div className="row"><input type="number" min={1} max={50} style={{ width: 100 }} value={max} onChange={(e) => setMax(Number(e.target.value))} data-testid="d-max" /><button onClick={() => run(() => api.setMaxDevices(id, max))} data-testid="d-set-max">{t("lic_setMax")}</button></div></Field>
      </>)}
      <hr className="sep" />
      <h4>{t("lic_devices")} ({l.devices.length}/{l.maxDevices})</h4>
      <table><tbody>{l.devices.map((d) => <tr key={d} data-testid={"dev-" + d}><td className="mono">{d}</td><td>{l.hw?.[d] ? "🔒 " + t("lic_hw") : ""}</td>
        <td><div className="row end" style={{ margin: 0 }}>
          {!revoked && <button onClick={() => { setXfer(d); setNewDev(""); setNewReq(""); }} data-testid={"xfer-" + d}>{t("lic_transfer")}</button>}
          {!revoked && l.devices.length > 1 && <button onClick={() => run(() => api.removeDevice(id, d), t("lic_removeDevice") + " " + d + "?")}>{t("lic_removeDevice")}</button>}
        </div></td></tr>)}</tbody></table>
      {!revoked && (
        <div style={{ marginTop: 12 }}>
          {xfer ? <p className="muted">{t("lic_transferHelp")} ({t("lic_oldCode")}: <span className="mono">{xfer}</span>)</p> : null}
          <div className="grid2">
            <Field label={t("lic_requestCode")}><textarea rows={2} className="mono" value={newReq} onChange={(e) => setNewReq(e.target.value)} data-testid="d-req" /></Field>
            <Field label={xfer ? t("lic_newDevice") : t("lic_orManual")}><input className="mono" value={newDev} disabled={!!newReq.trim()} onChange={(e) => setNewDev(e.target.value)} data-testid="d-newdev" /></Field>
          </div>
          <div className="row">
            {xfer && <button className="primary" disabled={!newReq.trim() && !newDev.trim()} data-testid="d-do-transfer" onClick={async () => { try { const x = await target(); await run(() => api.transfer(id, xfer, x.code, x.parts), t("lic_transferHelp")); setXfer(null); setNewReq(""); setNewDev(""); } catch (e) { toast(err(e), "err"); } }}>{t("lic_transfer")}</button>}
            {!xfer && <button disabled={!newReq.trim() && !newDev.trim()} data-testid="d-add-device" onClick={async () => { try { const x = await target(); await run(() => api.addDevice(id, x.code, x.parts)); setNewReq(""); setNewDev(""); } catch (e) { toast(err(e), "err"); } }}>{t("lic_addDevice")}</button>}
            {xfer && <button onClick={() => setXfer(null)}>{t("cancel")}</button>}
          </div>
        </div>
      )}
      <hr className="sep" />
      <h4>{t("lic_history")}</h4>
      <ul className="hist" data-testid="d-history">{[...l.history].reverse().map((h) => <li key={h.seq + h.action}><span className="muted">{fmtDT(h.ts)}</span><b>{h.action}</b><span className="mono muted">#{h.seq} {h.detail}</span></li>)}</ul>
      <p className="muted">{t("lic_publishNote")}</p>
    </Modal>
  );
}
