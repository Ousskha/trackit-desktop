import { db, ensureSettings } from "./db";

/** localStorage keys preserved across factory reset (license/activation). */
const PRESERVE_LS_PREFIXES = ["vf_license", "vf_activation", "license_"];

export async function factoryReset(options: { keepAdmin?: boolean } = {}): Promise<void> {
  const { keepAdmin = true } = options;

  // Snapshot the current settings to preserve license and company identity.
  const settings = await ensureSettings();
  const preservedSettings = {
    companyName: settings.companyName,
    logo: settings.logo,
    currency: settings.currency,
    phone: settings.phone,
    address: settings.address,
    email: settings.email,
    ice: settings.ice,
    footerNote: settings.footerNote,
    invoiceFormat: settings.invoiceFormat,
    lowStockThreshold: settings.lowStockThreshold,
    soundAlerts: settings.soundAlerts,
    // Preserve all document sequences so factory reset can NEVER create
    // duplicate document numbers. New documents after reset continue from
    // where they left off, even though all historical documents are cleared.
    saleSeq: settings.saleSeq ?? 0,
    purchaseSeq: settings.purchaseSeq ?? 0,
    paymentSeq: settings.paymentSeq ?? 0,
  };

  // Keep first admin if requested
  let adminSnapshot: any = null;
  if (keepAdmin) {
    const admins = await db.users.where("role").equals("admin").toArray();
    if (admins.length) {
      const first = admins.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0];
      adminSnapshot = { ...first };
      delete adminSnapshot.id;
    }
  }

  const tables = [
    "products", "categories", "purchases", "sales",
    "customers", "suppliers", "payments", "users",
    "settings", "activity", "loans", "loanRepayments",
  ];
  await db.transaction("rw", db.tables, async () => {
    for (const t of tables) {
      // @ts-ignore
      await db.table(t).clear();
    }
    await db.settings.add(preservedSettings as any);
    if (adminSnapshot) await db.users.add(adminSnapshot);
  });

  // Wipe localStorage except license/activation keys
  const keep: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (PRESERVE_LS_PREFIXES.some((p) => k.startsWith(p))) {
      keep[k] = localStorage.getItem(k)!;
    }
  }
  localStorage.clear();
  Object.entries(keep).forEach(([k, v]) => localStorage.setItem(k, v));
}
