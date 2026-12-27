type D = {
  title: string; subtitle: string; file: string; configs: string; presets: string; mine: string; configName: string; save: string; del: string; untitled: string; saved: string; saveFail: string;
  selection: string; modes: Record<"all" | "categories" | "products" | "mixed", string>; uncat: string; search: string; count: (sel: number, shown: number) => string;
  filters: string; basis: string; sale: string; purchase: string; stockF: string; stockOpts: Record<"all" | "in" | "low" | "out", string>; min: string; max: string;
  display: string; prices: string; priceOpts: Record<"sale" | "purchase" | "both" | "none", string>; costWarn: string; shows: Record<"image" | "name" | "sku" | "cat" | "unit" | "qty", string>; group: string; noDesc: string;
  layout: string; format: string; orient: string; portrait: string; landscape: string; cols: string; imgSize: string; spacing: string; margin: string; cover: string; titleIn: string;
  sizes: Record<"s" | "m" | "l", string>; spacings: Record<"compact" | "normal" | "airy", string>; print: string; pages: (n: number) => string; empty: string;
};
export const PR: Record<"ar" | "fr" | "en", D> = {
  ar: {
    title: "تقرير المنتجات", subtitle: "نفس تصميم الكتالوغ: معاينة ثم PDF", file: "تقرير-المنتجات", configs: "الإعدادات المحفوظة", presets: "قوالب جاهزة", mine: "إعداداتي", configName: "اسم الإعداد", save: "حفظ", del: "حذف", untitled: "تقرير بدون اسم", saved: "تم الحفظ", saveFail: "تعذر الحفظ",
    selection: "اختيار المنتجات", modes: { all: "كل المنتجات", categories: "فئات مختارة", products: "منتجات مختارة", mixed: "مختلط (فئات + منتجات)" }, uncat: "منتجات أخرى", search: "بحث عن منتج", count: (s, n) => `${s} منتج مختار، ${n} بعد التصفية`,
    filters: "التصفية", basis: "السعر المعتمد", sale: "سعر البيع", purchase: "سعر الشراء", stockF: "المخزون", stockOpts: { all: "الكل", in: "متوفر", low: "مخزون منخفض", out: "نفد المخزون" }, min: "أدنى سعر", max: "أقصى سعر",
    display: "العرض", prices: "الأسعار", priceOpts: { sale: "سعر البيع فقط", purchase: "سعر الشراء فقط", both: "السعران معا", none: "بدون أسعار" }, costWarn: "تنبيه: سعر الشراء سري، لا تعطِ هذا التقرير للزبناء.",
    shows: { image: "الصورة", name: "الاسم", sku: "المرجع", cat: "الصنف", unit: "الوحدة", qty: "الكمية" }, group: "عنوان لكل فئة", noDesc: "الوصف والفئات الفرعية غير متوفرة: لا توجد في قاعدة بيانات المنتجات.",
    layout: "الصفحة", format: "الحجم", orient: "الاتجاه", portrait: "عمودي", landscape: "أفقي", cols: "الأعمدة", imgSize: "حجم الصورة", spacing: "التباعد", margin: "الهوامش", cover: "صفحة غلاف", titleIn: "العنوان",
    sizes: { s: "صغير", m: "متوسط", l: "كبير" }, spacings: { compact: "مضغوط", normal: "عادي", airy: "واسع" }, print: "طباعة", pages: (n) => `${n} صفحة`, empty: "لا توجد منتجات مطابقة",
  },
  fr: {
    title: "Rapport produits", subtitle: "Même design que le catalogue : aperçu puis PDF", file: "rapport-produits", configs: "Configurations", presets: "Modèles prêts", mine: "Mes configurations", configName: "Nom de la configuration", save: "Enregistrer", del: "Supprimer", untitled: "Rapport sans nom", saved: "Enregistré", saveFail: "Échec de l'enregistrement",
    selection: "Sélection des produits", modes: { all: "Tous les produits", categories: "Catégories choisies", products: "Produits choisis", mixed: "Mixte (catégories + produits)" }, uncat: "Autres produits", search: "Chercher un produit", count: (s, n) => `${s} produit(s) sélectionné(s), ${n} après filtres`,
    filters: "Filtres", basis: "Prix de référence", sale: "Prix de vente", purchase: "Prix d'achat", stockF: "Stock", stockOpts: { all: "Tous", in: "En stock", low: "Stock bas", out: "Rupture" }, min: "Prix minimum", max: "Prix maximum",
    display: "Affichage", prices: "Prix", priceOpts: { sale: "Prix de vente seul", purchase: "Prix d'achat seul", both: "Les deux prix", none: "Sans prix" }, costWarn: "Attention : le prix d'achat est confidentiel, ne donnez pas ce rapport aux clients.",
    shows: { image: "Photo", name: "Nom", sku: "Référence", cat: "Catégorie", unit: "Unité", qty: "Quantité" }, group: "Un titre par catégorie", noDesc: "Description et sous-catégories indisponibles : absentes de la base produits.",
    layout: "Page", format: "Format", orient: "Orientation", portrait: "Portrait", landscape: "Paysage", cols: "Colonnes", imgSize: "Taille des images", spacing: "Espacement", margin: "Marges", cover: "Page de couverture", titleIn: "Titre",
    sizes: { s: "Petit", m: "Moyen", l: "Grand" }, spacings: { compact: "Compact", normal: "Normal", airy: "Aéré" }, print: "Imprimer", pages: (n) => `${n} page(s)`, empty: "Aucun produit ne correspond",
  },
  en: {
    title: "Product report", subtitle: "Same design as the catalogue: preview, then PDF", file: "product-report", configs: "Saved configurations", presets: "Ready-made", mine: "My configurations", configName: "Configuration name", save: "Save", del: "Delete", untitled: "Untitled report", saved: "Saved", saveFail: "Could not save",
    selection: "Product selection", modes: { all: "All products", categories: "Selected categories", products: "Selected products", mixed: "Mixed (categories + products)" }, uncat: "Other products", search: "Search a product", count: (s, n) => `${s} selected, ${n} after filters`,
    filters: "Filters", basis: "Price basis", sale: "Selling price", purchase: "Purchase price", stockF: "Stock", stockOpts: { all: "All", in: "In stock", low: "Low stock", out: "Out of stock" }, min: "Minimum price", max: "Maximum price",
    display: "Display", prices: "Prices", priceOpts: { sale: "Selling price only", purchase: "Purchase price only", both: "Both prices", none: "No prices" }, costWarn: "Warning: purchase price is confidential. Do not give this report to customers.",
    shows: { image: "Photo", name: "Name", sku: "SKU / reference", cat: "Category", unit: "Unit", qty: "Quantity" }, group: "One heading per category", noDesc: "Description and subcategories are unavailable: the product database has no such fields.",
    layout: "Page", format: "Format", orient: "Orientation", portrait: "Portrait", landscape: "Landscape", cols: "Columns", imgSize: "Image size", spacing: "Spacing", margin: "Margins", cover: "Cover page", titleIn: "Title",
    sizes: { s: "Small", m: "Medium", l: "Large" }, spacings: { compact: "Compact", normal: "Normal", airy: "Airy" }, print: "Print", pages: (n) => `${n} page(s)`, empty: "No matching products",
  },
};
