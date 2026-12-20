export type PermissionKey =
  | "sales"
  | "purchases"
  | "stock"
  | "customers"
  | "suppliers"
  | "debts"
  | "profits"
  | "manage_users"
  | "delete_invoices"
  | "edit_prices"
  | "manage_products"
  | "expenses";

export const PERMISSIONS: { key: PermissionKey; label: string }[] = [
  { key: "sales", label: "الوصول إلى المبيعات" },
  { key: "purchases", label: "الوصول إلى المشتريات" },
  { key: "stock", label: "الوصول إلى المخزون" },
  { key: "customers", label: "الوصول إلى العملاء" },
  { key: "suppliers", label: "الوصول إلى الموردين" },
  { key: "debts", label: "الوصول إلى الديون / الكريدي" },
  { key: "profits", label: "الوصول إلى التقارير و الأرباح" },
  { key: "manage_users", label: "إدارة المستخدمين" },
  { key: "delete_invoices", label: "حذف الفواتير" },
  { key: "edit_prices", label: "تعديل الأسعار" },
  { key: "manage_products", label: "تعديل و إدارة المنتجات" },
  { key: "expenses", label: "الوصول إلى المصاريف" },
];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSIONS.map((p) => p.key);

export const DEFAULT_USER_PERMISSIONS: PermissionKey[] = [
  "sales",
  "customers",
  "stock",
];

export function hasPermission(
  user: { role?: string; permissions?: string[] } | null | undefined,
  key: PermissionKey,
): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  return (user.permissions || []).includes(key);
}

const PERM_FR: Record<string, string> = { sales: "Accès aux ventes", purchases: "Accès aux achats", stock: "Accès au stock", customers: "Accès aux clients", suppliers: "Accès aux fournisseurs", debts: "Accès aux dettes / crédit", profits: "Accès aux rapports et bénéfices", manage_users: "Gérer les utilisateurs", delete_invoices: "Supprimer les factures", edit_prices: "Modifier les prix", manage_products: "Modifier et gérer les produits", expenses: "Accès aux dépenses" };
const PERM_EN: Record<string, string> = { sales: "Access sales", purchases: "Access purchases", stock: "Access stock", customers: "Access customers", suppliers: "Access suppliers", debts: "Access debts / credit", profits: "Access reports and profits", manage_users: "Manage users", delete_invoices: "Delete invoices", edit_prices: "Edit prices", manage_products: "Edit and manage products", expenses: "Access expenses" };
export function permLabel(p: { key: string; label: string }, lang: string): string {
  return lang === "fr" ? PERM_FR[p.key] || p.label : lang === "en" ? PERM_EN[p.key] || p.label : p.label;
}
