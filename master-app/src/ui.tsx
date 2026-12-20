import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useI18n } from "./i18n";

export function Modal({ title, onClose, children, wide, testid }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; testid?: string }) {
  const { t } = useI18n();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={"modal" + (wide ? " wide" : "")} role="dialog" aria-modal="true" data-testid={testid}>
        <div className="modal-h"><h3>{title}</h3><button className="icon" onClick={onClose} aria-label={t("close")}>✕</button></div>
        <div className="modal-b">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Badge({ s }: { s: string }) {
  const { t } = useI18n();
  return <span className={"badge b-" + s} data-status={s}>{t("st_" + s)}</span>;
}

interface Ctx { toast: (m: string, kind?: "ok" | "err") => void; confirm: (m: string) => Promise<boolean> }
const C = createContext<Ctx>(null as unknown as Ctx);
export const useUi = () => useContext(C);

export function UiProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<{ id: number; m: string; kind: string }[]>([]);
  const [ask, setAsk] = useState<{ m: string; res: (b: boolean) => void } | null>(null);
  const id = useRef(0);
  const toast = useCallback((m: string, kind: "ok" | "err" = "ok") => {
    const n = ++id.current;
    setToasts((x) => [...x, { id: n, m, kind }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== n)), kind === "err" ? 7000 : 3500);
  }, []);
  const confirm = useCallback((m: string) => new Promise<boolean>((res) => setAsk({ m, res })), []);
  return (
    <C.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts" aria-live="polite">{toasts.map((x) => <div key={x.id} className={"toast " + x.kind} data-testid={"toast-" + x.kind}>{x.m}</div>)}</div>
      {ask && (
        <Modal title={t("confirm")} onClose={() => { ask.res(false); setAsk(null); }} testid="confirm">
          <p>{ask.m}</p>
          <div className="row end">
            <button onClick={() => { ask.res(false); setAsk(null); }}>{t("no")}</button>
            <button className="danger" data-testid="confirm-yes" onClick={() => { ask.res(true); setAsk(null); }}>{t("yes")}</button>
          </div>
        </Modal>
      )}
    </C.Provider>
  );
}

export function CopyBtn({ text, label }: { text: string; label?: string }) {
  const { t } = useI18n();
  const { toast } = useUi();
  return <button onClick={async () => { try { await navigator.clipboard.writeText(text); toast(t("copied")); } catch { toast(text, "err"); } }}>{label ?? t("copy")}</button>;
}

export function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}
