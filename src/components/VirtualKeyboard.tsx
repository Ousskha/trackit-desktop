import { UI_LABELS, VK_KEYS } from "@/lib/ui-labels";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Keyboard, Delete, ArrowBigUp, X, ChevronUp, ChevronDown, CornerDownLeft, Maximize2 } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import type { Lang } from "@/lib/i18n";

/**
 * On-screen keyboard.
 * A small keyboard icon appears on the text field that has focus (search boxes, product /
 * customer / supplier names, notes…). Nothing opens by itself: the keyboard shows ONLY when the
 * icon is pressed, in the language of the application (ar / fr / en). Mounted once at the app
 * root, so every text input and textarea gets it with no per-page wiring.
 * Opt out on a field with data-no-vk.
 */

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
const PUNCT = [".", ",", "-", "'", "/", "@", "(", ")", "%", "+", ":", "!", "?"];
const LAYOUTS: Record<Lang, { rows: string[][]; extra?: string[] }> = {
  ar: {
    rows: [
      ["ض", "ص", "ث", "ق", "ف", "غ", "ع", "ه", "خ", "ح", "ج", "د"],
      ["ش", "س", "ي", "ب", "ل", "ا", "ت", "ن", "م", "ك", "ط"],
      ["ئ", "ء", "ؤ", "ر", "لا", "ى", "ة", "و", "ز", "ظ", "ذ"],
    ],
    extra: ["،", "؟", "؛", "أ", "إ", "آ", "ـ"],
  },
  fr: {
    rows: [
      ["a", "z", "e", "r", "t", "y", "u", "i", "o", "p"],
      ["q", "s", "d", "f", "g", "h", "j", "k", "l", "m"],
      ["w", "x", "c", "v", "b", "n"],
    ],
    extra: ["é", "è", "ê", "à", "â", "ç", "ù", "û", "ô", "î", "ï", "ë", "œ"],
  },
  en: {
    rows: [
      ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
      ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
      ["z", "x", "c", "v", "b", "n", "m"],
    ],
  },
};

type Field = HTMLInputElement | HTMLTextAreaElement;
const TEXT_TYPES = new Set(["", "text", "search", "email", "tel", "url"]);

function eligible(el: EventTarget | null): el is Field {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false;
  if (el.disabled || el.readOnly || el.hasAttribute("data-no-vk")) return false;
  if (el instanceof HTMLInputElement && !TEXT_TYPES.has(el.type)) return false;
  return el.getClientRects().length > 0;
}

function insertText(el: Field, text: string, backspace = false) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  let next: string;
  let caret: number;
  if (backspace) {
    if (start !== end) { next = el.value.slice(0, start) + el.value.slice(end); caret = start; }
    else if (start > 0) { next = el.value.slice(0, start - 1) + el.value.slice(end); caret = start - 1; }
    else return;
  } else {
    next = el.value.slice(0, start) + text + el.value.slice(end);
    caret = start + text.length;
  }
  // React-controlled inputs only see changes made through the native setter + an input event.
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, next);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  try { el.setSelectionRange(caret, caret); } catch { /* some input types have no selection */ }
}

export default function VirtualKeyboard() {
  const { lang } = useLanguage();
  const layout = LAYOUTS[lang as Lang] || LAYOUTS.en;
  const [field, setField] = useState<Field | null>(null);
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(false);
  const [dockTop, setDockTop] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorText, setEditorText] = useState("");
  const editorRef = useRef(false);
  editorRef.current = editorOpen;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const fieldRef = useRef<Field | null>(null);
  fieldRef.current = field;
  const cancelEditorRef = useRef<() => void>(() => {});
  const openRef = useRef(false);
  openRef.current = open;

  // track the focused text field
  useEffect(() => {
    const onFocus = (e: FocusEvent) => { if (eligible(e.target)) setField(e.target as Field); };
    const onBlur = () => {
      // keep the field while the keyboard is open (keys never take focus); otherwise forget it
      setTimeout(() => {
        if (openRef.current || editorRef.current) return;
        const a = document.activeElement;
        if (!eligible(a)) setField(null);
      }, 150);
    };
    // a Radix dialog's focus trap must not pull focus out of the editor popup
    const allowEditorFocus = (e: FocusEvent) => { if ((e.target as HTMLElement | null)?.closest?.("[data-te-ui]")) e.stopImmediatePropagation(); };
    // ...and must not pull it back when focus moves from the dialog field into the editor (or back out)
    const allowEditorFocusOut = (e: FocusEvent) => {
      const to = e.relatedTarget as HTMLElement | null;
      const from = e.target as HTMLElement | null;
      if (to?.closest?.("[data-te-ui]") || from?.closest?.("[data-te-ui]")) e.stopImmediatePropagation();
    };
    window.addEventListener("focusout", allowEditorFocusOut, true);
    window.addEventListener("focusin", allowEditorFocus, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    return () => { window.removeEventListener("focusin", allowEditorFocus, true); window.removeEventListener("focusout", allowEditorFocusOut, true); document.removeEventListener("focusin", onFocus); document.removeEventListener("focusout", onBlur); };
  }, []);

  // the icon follows its field (scroll / resize / animation) while a field is active
  useEffect(() => {
    if (!field) { setPos(null); return; }
    let raf = 0;
    let last = "";
    const tick = () => {
      if (!field.isConnected) { setField(null); setOpen(false); return; }
      const r = field.getBoundingClientRect();
      const rtl = getComputedStyle(field).direction === "rtl";
      const x = Math.round(rtl ? r.left + 6 : r.right - 30);
      const y = Math.round(r.top + r.height / 2 - 12);
      const key = `${x},${y},${r.width > 0}`;
      if (key !== last) { last = key; setPos(r.width > 0 && r.height > 0 ? { x, y } : null); }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [field]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape closes only our own layer (editor popup / keyboard) — never the dialog underneath
      if (editorRef.current) { e.stopImmediatePropagation(); e.preventDefault(); cancelEditorRef.current(); }
      else if (openRef.current) { e.stopImmediatePropagation(); e.preventDefault(); setOpen(false); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  const toggle = useCallback(() => {
    const f = fieldRef.current;
    if (!f) return;
    if (!openRef.current) {
      const r = f.getBoundingClientRect();
      setDockTop(r.top + r.height / 2 > window.innerHeight * 0.5); // keep the field visible
    }
    setOpen((o) => !o);
    f.focus({ preventScroll: true });
  }, []);

  const openEditor = () => {
    const f = fieldRef.current;
    if (!f) return;
    setOpen(false);
    setEditorText(f.value);
    setEditorOpen(true);
  };
  const applyEditor = () => {
    const f = fieldRef.current;
    if (f) {
      const proto = f instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      // single-line inputs cannot hold line breaks
      const next = f instanceof HTMLInputElement ? editorText.replace(/\s*\n+\s*$/, "").replace(/^\s*\n+\s*/, "").replace(/\s*\n+\s*/g, " ") : editorText;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(f, next);
      f.dispatchEvent(new Event("input", { bubbles: true }));
      f.dispatchEvent(new Event("change", { bubbles: true }));
    }
    setEditorOpen(false);
    f?.focus({ preventScroll: true });
  };
  const cancelEditor = () => { setEditorOpen(false); fieldRef.current?.focus({ preventScroll: true }); };
  cancelEditorRef.current = cancelEditor;

  const press = (key: string) => {
    const f = fieldRef.current;
    if (!f) return;
    f.focus({ preventScroll: true });
    if (key === "BACK") insertText(f, "", true);
    else if (key === "ENTER") {
      if (f instanceof HTMLTextAreaElement) insertText(f, "\n");
      else {
        for (const type of ["keydown", "keyup"]) f.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", bubbles: true }));
        setOpen(false);
      }
    } else {
      insertText(f, shift && lang !== "ar" ? key.toUpperCase() : key);
      if (shift) setShift(false);
    }
  };

  // keys must never steal focus from the field, and a Radix dialog must not treat them as "outside" clicks
  const guard = {
    onMouseDown: (e: React.MouseEvent) => { e.preventDefault(); e.nativeEvent.stopImmediatePropagation(); },
    onPointerDown: (e: React.PointerEvent) => { e.nativeEvent.stopImmediatePropagation(); },
    onTouchStart: (e: React.TouchEvent) => { e.nativeEvent.stopImmediatePropagation(); },
  };

  if (!field || !pos || typeof document === "undefined") return null;
  const dir = lang === "ar" ? "rtl" : "ltr";
  const keyCls = "h-11 min-w-[34px] flex-1 rounded-md border border-border bg-card text-sm font-medium shadow-sm active:bg-primary active:text-primary-foreground hover:bg-secondary select-none";

  return createPortal(
    <>
      <button
        type="button"
        tabIndex={-1}
        data-vk-ui
        aria-label={UI_LABELS[lang as keyof typeof UI_LABELS]?.keyboard || "Keyboard"}
        title={UI_LABELS[lang as keyof typeof UI_LABELS]?.keyboard || "Keyboard"}
        {...guard}
        onClick={toggle}
        style={{ position: "fixed", left: pos.x, top: pos.y, zIndex: 100000, pointerEvents: "auto" }}
        className={`h-6 w-6 rounded-md border border-border bg-card/95 flex items-center justify-center shadow-sm hover:bg-secondary ${open ? "text-primary border-primary" : "text-muted-foreground"}`}
      >
        <Keyboard className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        data-vk-ui
        data-testid="text-editor-open"
        aria-label={UI_LABELS[lang as keyof typeof UI_LABELS]?.textEditor || "Text editor"}
        title={lang === "ar" ? "محرر النص الموسع" : lang === "fr" ? "Éditeur de texte étendu" : "Expanded text editor"}
        {...guard}
        onClick={openEditor}
        style={{ position: "fixed", left: pos.x + (lang === "ar" ? 26 : -26), top: pos.y, zIndex: 100000, pointerEvents: "auto" }}
        className="h-6 w-6 rounded-md border border-border bg-card/95 flex items-center justify-center shadow-sm hover:bg-secondary text-muted-foreground"
      >
        <Maximize2 className="w-3.5 h-3.5" />
      </button>
      {editorOpen && (
        <div
          data-vk-ui
          data-te-ui
          dir={dir}
          {...guard}
          onMouseDown={(e) => { e.nativeEvent.stopImmediatePropagation(); }}
          style={{ position: "fixed", inset: 0, zIndex: 100002, pointerEvents: "auto", background: "rgba(0,0,0,.45)" }}
          className="flex items-center justify-center p-3"
        >
          <div className="w-full max-w-2xl rounded-xl border border-border bg-background p-3 shadow-2xl">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              {field.maxLength > 0 ? `${editorText.length}/${field.maxLength} · ` : ""}
              {(field.getAttribute("aria-label") || field.getAttribute("placeholder") || "") || (lang === "ar" ? "محرر النص" : lang === "fr" ? "Éditeur de texte" : "Text editor")}
            </p>
            <textarea
              autoFocus
              data-no-vk
              data-testid="text-editor-area"
              value={editorText}
              onChange={(e) => setEditorText(e.target.value)}
              onKeyDown={(e) => {
                e.nativeEvent.stopImmediatePropagation();
                if (e.key === "Escape") { e.preventDefault(); cancelEditor(); }
                else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); applyEditor(); }
              }}
              rows={10}
              maxLength={field.maxLength > 0 ? field.maxLength : undefined}
              dir="auto"
              className="w-full min-h-[40vh] resize-y rounded-lg border border-border bg-background p-3 text-base"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" data-testid="text-editor-cancel" className="h-9 rounded-lg border border-border px-4 text-sm" onClick={cancelEditor}>{lang === "ar" ? "إلغاء" : lang === "fr" ? "Annuler" : "Cancel"}</button>
              <button type="button" data-testid="text-editor-apply" className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground" onClick={applyEditor}>{lang === "ar" ? "تطبيق" : lang === "fr" ? "Appliquer" : "Apply"}</button>
            </div>
          </div>
        </div>
      )}
      {open && (
        <div
          data-vk-ui
          dir={dir}
          {...guard}
          style={{ position: "fixed", left: 0, right: 0, [dockTop ? "top" : "bottom"]: 0, zIndex: 100001, pointerEvents: "auto" }}
          className="mx-auto w-full max-w-[760px] rounded-t-xl border border-border bg-background/98 p-2 shadow-2xl backdrop-blur"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-medium text-muted-foreground">{lang === "ar" ? "لوحة المفاتيح — عربي" : lang === "fr" ? "Clavier — Français (AZERTY)" : "Keyboard — English"}</span>
            <div className="flex gap-1">
              <button type="button" className="h-7 w-7 rounded-md border border-border flex items-center justify-center" onClick={() => setDockTop((d) => !d)} aria-label={VK_KEYS[lang as keyof typeof VK_KEYS]?.move || "Move"}>
                {dockTop ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
              <button type="button" className="h-7 w-7 rounded-md border border-border flex items-center justify-center" onClick={() => setOpen(false)} aria-label={VK_KEYS[lang as keyof typeof VK_KEYS]?.close || "Close"}>
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex gap-1">{DIGITS.map((k) => <button key={k} type="button" className={keyCls} onClick={() => press(k)}>{k}</button>)}</div>
            {layout.rows.map((row, i) => (
              <div key={i} className="flex gap-1">
                {i === layout.rows.length - 1 && lang !== "ar" && (
                  <button type="button" className={`${keyCls} max-w-[56px] ${shift ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setShift((s) => !s)} aria-label={VK_KEYS[lang as keyof typeof VK_KEYS]?.shift || "Shift"}><ArrowBigUp className="w-4 h-4 mx-auto" /></button>
                )}
                {row.map((k) => <button key={k} type="button" className={keyCls} onClick={() => press(k)}>{shift && lang !== "ar" ? k.toUpperCase() : k}</button>)}
                {i === layout.rows.length - 1 && (
                  <button type="button" className={`${keyCls} max-w-[64px]`} onClick={() => press("BACK")} aria-label={VK_KEYS[lang as keyof typeof VK_KEYS]?.backspace || "Backspace"}><Delete className="w-4 h-4 mx-auto" /></button>
                )}
              </div>
            ))}
            {layout.extra && <div className="flex gap-1">{layout.extra.map((k) => <button key={k} type="button" className={keyCls} onClick={() => press(k)}>{shift && lang !== "ar" ? k.toUpperCase() : k}</button>)}</div>}
            <div className="flex gap-1">
              {PUNCT.slice(0, 6).map((k) => <button key={k} type="button" className={`${keyCls} max-w-[44px]`} onClick={() => press(k)}>{k}</button>)}
              <button type="button" className={`${keyCls} flex-[4]`} onClick={() => press(" ")} aria-label={VK_KEYS[lang as keyof typeof VK_KEYS]?.space || "Space"}>␣</button>
              {PUNCT.slice(6).map((k) => <button key={k} type="button" className={`${keyCls} max-w-[44px]`} onClick={() => press(k)}>{k}</button>)}
              <button type="button" className={`${keyCls} max-w-[64px] bg-primary text-primary-foreground`} onClick={() => press("ENTER")} aria-label={VK_KEYS[lang as keyof typeof VK_KEYS]?.enter || "Enter"}><CornerDownLeft className="w-4 h-4 mx-auto" /></button>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
