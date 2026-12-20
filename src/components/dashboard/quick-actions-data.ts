import {
  Boxes,
  HandCoins,
  Package,
  ShoppingCart,
  Tags,
  Truck,
  UserPlus,
  Users,
  Wallet,
  Warehouse,
} from "lucide-react";
import type { ComponentType } from "react";
import type { PermissionKey } from "@/lib/permissions";

type Trio = { ar: string; fr: string; en: string };

export type QuickActionGroupId = "sales" | "inventory" | "finance" | "contacts";

export type QuickActionDef = {
  to: string;
  icon: ComponentType<{ className?: string }>;
  perm?: PermissionKey;
  group: QuickActionGroupId;
  labels: Trio;
  subs: Trio;
};

/** Group order and titles shown inside the Quick Actions panel. */
export const QUICK_ACTION_GROUPS: { id: QuickActionGroupId; title: Trio }[] = [
  { id: "sales", title: { ar: "المبيعات والمشتريات", fr: "Ventes et achats", en: "Sales & purchases" } },
  { id: "inventory", title: { ar: "المنتجات والمخزون", fr: "Produits et stock", en: "Products & inventory" } },
  { id: "finance", title: { ar: "العمليات المالية", fr: "Opérations financières", en: "Financial operations" } },
  { id: "contacts", title: { ar: "الزبائن والموردون", fr: "Clients et fournisseurs", en: "Customers & suppliers" } },
];

/**
 * Every entry points at a real page that already exists in the app — no
 * decorative buttons. Labels carry all three languages so the search field
 * matches whatever language the user types in.
 */
export const QUICK_ACTIONS: QuickActionDef[] = [
  {
    to: "/sales",
    icon: ShoppingCart,
    perm: "sales",
    group: "sales",
    labels: { ar: "بيع جديد", fr: "Nouvelle vente", en: "New sale" },
    subs: { ar: "فاتورة بيع جديدة", fr: "Nouvelle facture de vente", en: "New sales invoice" },
  },
  {
    to: "/purchases",
    icon: Truck,
    perm: "purchases",
    group: "sales",
    labels: { ar: "شراء جديد", fr: "Nouvel achat", en: "New purchase" },
    subs: { ar: "فاتورة شراء جديدة", fr: "Nouvelle facture d'achat", en: "New purchase invoice" },
  },
  {
    to: "/catalog?tab=products",
    icon: Package,
    perm: "manage_products",
    group: "inventory",
    labels: { ar: "إضافة منتج", fr: "Ajouter un produit", en: "Add product" },
    subs: { ar: "إضافة منتج للكتالوج", fr: "Ajouter au catalogue", en: "Add a product to the catalog" },
  },
  {
    to: "/catalog?tab=categories",
    icon: Tags,
    perm: "manage_products",
    group: "inventory",
    labels: { ar: "إضافة صنف", fr: "Ajouter une catégorie", en: "Add category" },
    subs: { ar: "صنف جديد في الكتالوج", fr: "Nouvelle catégorie", en: "New catalog category" },
  },
  {
    to: "/stock",
    icon: Warehouse,
    perm: "stock",
    group: "inventory",
    labels: { ar: "حركة مخزون", fr: "Mouvement de stock", en: "Stock movement" },
    subs: { ar: "إدخال أو تعديل الكمية", fr: "Entrée ou ajustement", en: "Stock in or adjustment" },
  },
  {
    to: "/expenses",
    icon: Wallet,
    perm: "expenses",
    group: "finance",
    labels: { ar: "مصروف جديد", fr: "Nouvelle dépense", en: "Add expense" },
    subs: { ar: "تسجيل مصروف", fr: "Enregistrer une dépense", en: "Record a business expense" },
  },
  {
    to: "/debts?tab=customers",
    icon: HandCoins,
    perm: "debts",
    group: "finance",
    labels: { ar: "تحصيل من زبون", fr: "Encaisser d'un client", en: "Receive customer payment" },
    subs: { ar: "تسجيل دفعة من زبون", fr: "Paiement d'un client", en: "Record a customer payment" },
  },
  {
    to: "/debts?tab=suppliers",
    icon: Boxes,
    perm: "debts",
    group: "finance",
    labels: { ar: "تسديد لمورد", fr: "Payer un fournisseur", en: "Pay supplier" },
    subs: { ar: "تسجيل دفعة لمورد", fr: "Paiement à un fournisseur", en: "Record a supplier payment" },
  },
  {
    to: "/customers",
    icon: UserPlus,
    perm: "customers",
    group: "contacts",
    labels: { ar: "زبون جديد", fr: "Nouveau client", en: "Add customer" },
    subs: { ar: "إضافة زبون", fr: "Ajouter un client", en: "Add a new customer" },
  },
  {
    to: "/suppliers",
    icon: Users,
    perm: "suppliers",
    group: "contacts",
    labels: { ar: "مورد جديد", fr: "Nouveau fournisseur", en: "Add supplier" },
    subs: { ar: "إضافة مورد", fr: "Ajouter un fournisseur", en: "Add a new supplier" },
  },
];