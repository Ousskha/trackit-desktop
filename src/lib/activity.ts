import { db, type ActivityRefType } from "./db";
import { currentUser } from "./auth";
import type { Lang } from "./i18n";

export type ActivityAction =
  | "login"
  | "logout"
  | "product_add"
  | "product_edit"
  | "product_delete"
  | "sale_create"
  | "sale_delete"
  | "purchase_create"
  | "purchase_delete"
  | "user_add"
  | "user_edit"
  | "user_delete"
  | "backup"
  | "debt_payment"
  | "restore"
  | "restore_failed"
  | "stock_adjust"
  | "expense_create"
  | "expense_edit"
  | "expense_delete"
  | "sale_edit"
  | "purchase_edit"
  | "sale_void"
  | "purchase_void"
  | "payment_edit"
  | "contact_add"
  | "contact_edit"
  | "stock_in"
  | "stock_operation"
  | "loan_create"
  | "loan_edit"
  | "loan_delete"
  | "loan_repayment";

const ACTION_LABELS: Record<Lang, Record<string, string>> = {
  ar: {
    login: "تسجيل الدخول",
    logout: "تسجيل الخروج",
    product_add: "إضافة منتج",
    product_edit: "تعديل منتج",
    product_delete: "حذف منتج",
    sale_create: "إنشاء فاتورة بيع",
    sale_delete: "حذف فاتورة بيع",
    purchase_create: "إنشاء فاتورة شراء",
    purchase_delete: "حذف فاتورة شراء",
    user_add: "إضافة مستخدم",
    user_edit: "تعديل مستخدم",
    user_delete: "حذف مستخدم",
    backup: "إنشاء نسخة احتياطية",
    debt_payment: "تسجيل دفعة",
    restore: "استرجاع نسخة احتياطية",
    restore_failed: "فشل استرجاع نسخة احتياطية",
    stock_adjust: "تعديل المخزون",
    expense_create: "إضافة مصروف",
    expense_edit: "تعديل مصروف",
    expense_delete: "حذف مصروف",
    sale_edit: "تعديل فاتورة بيع",
    purchase_edit: "تعديل فاتورة شراء",
    sale_void: "إلغاء فاتورة بيع",
    purchase_void: "إلغاء فاتورة شراء",
    payment_edit: "تعديل تسوية",
    contact_add: "إضافة جهة اتصال",
    contact_edit: "تعديل جهة اتصال",
    stock_in: "إضافة مخزون",
    stock_operation: "حركة مخزون",
    loan_create: "تسجيل قرض",
    loan_edit: "تعديل قرض",
    loan_delete: "حذف قرض",
    loan_repayment: "تسديد قرض",
  },
  fr: {
    login: "Connexion",
    logout: "Déconnexion",
    product_add: "Ajout produit",
    product_edit: "Modification produit",
    product_delete: "Suppression produit",
    sale_create: "Création facture de vente",
    sale_delete: "Suppression facture de vente",
    purchase_create: "Création facture d'achat",
    purchase_delete: "Suppression facture d'achat",
    user_add: "Ajout utilisateur",
    user_edit: "Modification utilisateur",
    user_delete: "Suppression utilisateur",
    backup: "Création sauvegarde",
    debt_payment: "Règlement de dette",
    restore: "Restauration sauvegarde",
    restore_failed: "Échec de restauration",
    stock_adjust: "Ajustement du stock",
    expense_create: "Ajout dépense",
    expense_edit: "Modification dépense",
    expense_delete: "Suppression dépense",
    sale_edit: "Modification facture de vente",
    purchase_edit: "Modification facture d'achat",
    sale_void: "Annulation facture de vente",
    purchase_void: "Annulation facture d'achat",
    payment_edit: "Modification règlement",
    contact_add: "Ajout contact",
    contact_edit: "Modification contact",
    stock_in: "Entrée de stock",
    stock_operation: "Mouvement de stock",
    loan_create: "Enregistrement prêt",
    loan_edit: "Modification prêt",
    loan_delete: "Suppression prêt",
    loan_repayment: "Remboursement prêt",
  },
  en: {
    login: "Login",
    logout: "Logout",
    product_add: "Add product",
    product_edit: "Edit product",
    product_delete: "Delete product",
    sale_create: "Create sales invoice",
    sale_delete: "Delete sales invoice",
    purchase_create: "Create purchase invoice",
    purchase_delete: "Delete purchase invoice",
    user_add: "Add user",
    user_edit: "Edit user",
    user_delete: "Delete user",
    backup: "Create backup",
    debt_payment: "Debt settlement",
    restore: "Restore backup",
    restore_failed: "Restore failed",
    stock_adjust: "Stock adjustment",
    expense_create: "Add expense",
    expense_edit: "Edit expense",
    expense_delete: "Delete expense",
    sale_edit: "Edit sales invoice",
    purchase_edit: "Edit purchase invoice",
    sale_void: "Cancel sales invoice",
    purchase_void: "Cancel purchase invoice",
    payment_edit: "Edit settlement",
    contact_add: "Contact added",
    contact_edit: "Contact edited",
    stock_in: "Stock in",
    stock_operation: "Stock operation",
    loan_create: "Loan recorded",
    loan_edit: "Loan edited",
    loan_delete: "Loan deleted",
    loan_repayment: "Loan repayment",
  },
};

export function labelForAction(a: string, lang: Lang = "ar"): string {
  return ACTION_LABELS[lang]?.[a] || ACTION_LABELS.ar[a] || a;
}

export async function logActivity(
  action: ActivityAction,
  details?: string,
  ref?: { type: ActivityRefType; id: number | string },
) {
  try {
    const u = await currentUser();
    await db.activity.add({
      action,
      details,
      refType: ref?.type,
      refId: ref?.id,
      userId: u?.id,
      userName: u?.name || "غير معروف",
      date: Date.now(),
    });
  } catch {
    /* silent */
  }
}
