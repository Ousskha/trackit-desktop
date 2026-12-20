/**
 * Configurable invoice/receipt field preferences.
 * Stored in localStorage so they persist across sessions.
 * Applied consistently to preview, PDF, and printed output.
 */

export interface DocFieldPrefs {
  // Business info
  showLogo: boolean;
  showCompanyName: boolean;
  showCompanyAddress: boolean;
  showCompanyPhone: boolean;
  showCompanyEmail: boolean;
  showCompanyTaxId: boolean;
  // Document info
  showDocNumber: boolean;
  showDate: boolean;
  // Party info
  showCustomerSupplier: boolean;
  // Line items
  showProductColumn: boolean;
  showQtyColumn: boolean;
  showUnitPriceColumn: boolean;
  showLineTotalColumn: boolean;
  // Totals
  showSubtotal: boolean;
  showPaidAmount: boolean;
  showRemainingBalance: boolean;
  showGrandTotal: boolean;
  // Extras
  showPaymentMethod: boolean;
  showNote: boolean;
  showFooterNote: boolean;
}

const STORAGE_KEY = "vf_doc_field_prefs";

const DEFAULT_PREFS: DocFieldPrefs = {
  showLogo: true,
  showCompanyName: true,
  showCompanyAddress: true,
  showCompanyPhone: true,
  showCompanyEmail: false,
  showCompanyTaxId: true,
  showDocNumber: true,
  showDate: true,
  showCustomerSupplier: true,
  showProductColumn: true,
  showQtyColumn: true,
  showUnitPriceColumn: true,
  showLineTotalColumn: true,
  showSubtotal: true,
  showPaidAmount: true,
  showRemainingBalance: true,
  showGrandTotal: true,
  showPaymentMethod: true,
  showNote: true,
  showFooterNote: true,
};

/** The only fields the user can switch on or off — everything else keeps its default. */
export const EDITABLE_DOC_FIELDS = [
  "showLogo",
  "showCompanyName",
  "showCompanyPhone",
  "showCompanyAddress",
  "showCompanyTaxId",
  "showPaymentMethod",
  "showNote",
  "showFooterNote",
] as const satisfies readonly (keyof DocFieldPrefs)[];

export function getDocFieldPrefs(): DocFieldPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    const out = { ...DEFAULT_PREFS };
    for (const k of EDITABLE_DOC_FIELDS) if (typeof parsed[k] === "boolean") out[k] = parsed[k];
    return out;
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveDocFieldPrefs(prefs: DocFieldPrefs): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}

export function defaultDocFieldPrefs(): DocFieldPrefs {
  return { ...DEFAULT_PREFS };
}
