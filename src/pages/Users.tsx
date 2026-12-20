import { useEffect, useState } from "react";
import { confirmAction } from "@/lib/platform";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type AppUser } from "@/lib/db";
import { createUser, deleteUser, updateUser, currentUser } from "@/lib/auth";
import { permLabel, PERMISSIONS, ALL_PERMISSIONS, DEFAULT_USER_PERMISSIONS, PermissionKey } from "@/lib/permissions";
import { logActivity } from "@/lib/activity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, ShieldCheck, User as UserIcon, Power } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/hooks/use-t";
import PageHeader from "@/components/ui/page-header";
import StatCard from "@/components/ui/stat-card";
import EmptyState from "@/components/ui/empty-state";
import dict from "@/locales/users";
import { localeOf } from "@/lib/i18n";

export default function Users() {
  const { t, lang } = useT(dict);
  const users = useLiveQuery(async () => {
    const rows = await db.users.toArray();
    return rows.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }, []);
  const [me, setMe] = useState<AppUser | null>(null);
  useEffect(() => { currentUser().then(setMe); }, []);

  const toggleActive = async (u: AppUser) => {
    if (u.id === me?.id) return toast.error(t("cannotDisableSelf"));
    await updateUser(u.id!, { active: !(u.active ?? true) });
    await logActivity("user_edit", `${u.name}: ${u.active === false ? t("activate") : t("deactivate")}`);
  };

  const remove = async (u: AppUser) => {
    if (u.id === me?.id) return toast.error(t("cannotDeleteSelf"));
    if (!(await confirmAction(t("confirmDelete", { name: u.name })))) return;
    await deleteUser(u.id!);
    await logActivity("user_delete", u.name);
    toast.success(t("deleted"));
  };

  const adminCount = (users || []).filter((u) => u.role === "admin").length;
  const activeCount = (users || []).filter((u) => u.active !== false).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={
          <UserDialog>
            <Button variant="hero" size="lg"><Plus className="w-4 h-4" /> {t("newUser")}</Button>
          </UserDialog>
        }
      />

      <div className="grid grid-cols-3 gap-3">
        <StatCard inverse label={t("totalUsers")} value={(users || []).length} icon={UserIcon} />
        <StatCard label={t("admins")} value={adminCount} icon={ShieldCheck} />
        <StatCard label={t("activeUsers")} value={activeCount} icon={Power} />
      </div>

      {users && users.length === 0 && (
        <EmptyState icon={UserIcon} text={t("noUsers")} />
      )}

      {users && users.length > 0 && (
        <div className="vf-table-shell">
          <div className="hidden md:grid grid-cols-[1.6fr_110px_1fr_150px_110px_auto] gap-3 px-4 py-3 border-b border-border bg-secondary/50">
            <span className="eyebrow">{t("name")}</span>
            <span className="eyebrow">{t("role")}</span>
            <span className="eyebrow">{t("permissions")}</span>
            <span className="eyebrow">{t("createdAt")}</span>
            <span className="eyebrow">{t("status")}</span>
            <span className="eyebrow text-end">{t("actions")}</span>
          </div>
          <div className="divide-y divide-border">
            {users.map((u) => (
              <div key={u.id} className="grid grid-cols-1 md:grid-cols-[1.6fr_110px_1fr_150px_110px_auto] gap-2 md:gap-3 items-center px-4 py-3 hover:bg-secondary/40 transition-colors">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold text-xs shrink-0">
                    {u.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-[13px] truncate">{u.name}</p>
                    <p className="text-[10px] text-muted-foreground md:hidden">
                      {new Date(u.createdAt).toLocaleDateString(localeOf(lang))}
                    </p>
                  </div>
                </div>
                <div>
                  {u.role === "admin" ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-primary text-primary-foreground font-medium">{t("admin")}</span>
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-secondary font-medium text-muted-foreground">{t("member")}</span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {u.role === "admin" ? t("allPermissions") : t("permissionsCount", { count: u.permissions?.length ?? 0, total: ALL_PERMISSIONS.length })}
                </p>
                <p className="hidden md:block text-[11px] text-muted-foreground whitespace-nowrap">
                  {new Date(u.createdAt).toLocaleDateString(localeOf(lang))}
                </p>
                <div>
                  <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md border font-medium ${
                    u.active === false ? "border-destructive/40 text-destructive" : "border-success/40 text-success"
                  }`}>
                    {u.active === false ? t("disabledBadge") : t("activeLabel")}
                  </span>
                </div>
                <div className="flex items-center justify-end gap-1">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => toggleActive(u)} title={t("toggleActive")}>
                    <Power className={`w-4 h-4 ${u.active === false ? "text-destructive" : "text-success"}`} />
                  </Button>
                  <UserDialog user={u}>
                    <Button variant="ghost" size="icon" className="h-8 w-8" title={t("edit")}><Pencil className="w-4 h-4" /></Button>
                  </UserDialog>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => remove(u)} title={t("delete")}>
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function UserDialog({ user, children }: { user?: AppUser; children: React.ReactNode }) {
  const { t, lang } = useT(dict);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [pin, setPin] = useState("");
  const [role, setRole] = useState<"admin" | "user">(user?.role || "user");
  const [active, setActive] = useState(user?.active ?? true);
  const [perms, setPerms] = useState<PermissionKey[]>(
    (user?.permissions as PermissionKey[]) || DEFAULT_USER_PERMISSIONS,
  );

  useEffect(() => {
    if (open) {
      setName(user?.name || "");
      setPin("");
      setRole(user?.role || "user");
      setActive(user?.active ?? true);
      setPerms((user?.permissions as PermissionKey[]) || DEFAULT_USER_PERMISSIONS);
    }
  }, [open, user]);

  const toggle = (k: PermissionKey) =>
    setPerms((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  const save = async () => {
    if (!name.trim()) return toast.error(t("fillFields"));
    if (user?.id) {
      // Editing existing user — only update PIN if a new one is provided
      const patch: Partial<AppUser> = {
        name: name.trim(), role, active,
        permissions: role === "admin" ? ALL_PERMISSIONS : perms,
      };
      if (pin.trim()) patch.pin = pin.trim();
      await updateUser(user.id, patch);
      await logActivity("user_edit", name.trim());
      toast.success(t("edited"));
    } else {
      // Creating new user — PIN is required
      if (!pin.trim()) return toast.error(t("fillFields"));
      await createUser(name.trim(), pin.trim(), role, perms, active);
      await logActivity("user_add", name.trim());
      toast.success(t("userAdded"));
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{user ? t("editUserTitle") : t("newUserTitle")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>{t("name")}</Label><Input value={name} onChange={(e) => setName(e.target.value)} className="h-11" /></div>
            <div><Label>{t("pin")}</Label><Input value={pin} onChange={(e) => setPin(e.target.value)} placeholder={user ? "••••" : t("pin")} className="h-11" /></div>
          </div>

          <div>
            <Label className="mb-2 block">{t("role")}</Label>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setRole("admin")}
                className={`p-3 rounded-lg border text-start transition-colors ${role === "admin" ? "border-primary bg-secondary" : "border-border"}`}>
                <ShieldCheck className="w-4 h-4 mb-1 text-muted-foreground" />
                <p className="font-medium text-sm">{t("admin")}</p>
                <p className="text-[11px] text-muted-foreground">{t("allPermissions")}</p>
              </button>
              <button type="button" onClick={() => setRole("user")}
                className={`p-3 rounded-lg border text-start transition-colors ${role === "user" ? "border-primary bg-secondary" : "border-border"}`}>
                <UserIcon className="w-5 h-5 mb-1" />
                <p className="font-medium text-sm">{t("user")}</p>
                <p className="text-[11px] text-muted-foreground">{t("customPermissions")}</p>
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="w-4 h-4 accent-primary" />
            {t("accountEnabled")}
          </label>

          {role === "user" && (
            <div>
              <Label className="mb-2 block">{t("permissions")}</Label>
              <div className="grid sm:grid-cols-2 gap-2 p-1">
                {PERMISSIONS.map((p) => (
                  <label key={p.key}
                    className={`flex items-center gap-2 p-2.5 rounded-md border cursor-pointer transition-colors text-sm ${
                      perms.includes(p.key) ? "border-primary bg-secondary" : "border-border hover:border-primary/40"
                    }`}>
                    <input type="checkbox" checked={perms.includes(p.key)} onChange={() => toggle(p.key)} className="w-4 h-4 accent-primary" />
                    <span>{permLabel(p, lang)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="sticky bottom-0 bg-background pt-3"><Button variant="hero" size="lg" className="w-full" onClick={save}>{t("save")}</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
