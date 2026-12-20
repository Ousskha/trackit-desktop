import { ReactNode, useEffect, useState } from "react";
import { Navigate } from "@/lib/router";
import { currentUser } from "@/lib/auth";
import { hasPermission, PermissionKey } from "@/lib/permissions";
import { ShieldAlert } from "lucide-react";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/require-permission";

export default function RequirePermission({
  perm,
  children,
}: {
  perm: PermissionKey;
  children: ReactNode;
}) {
  const { t } = useT(dict);
  const [state, setState] = useState<"loading" | "ok" | "denied" | "noauth">("loading");
  useEffect(() => {
    (async () => {
      const u = await currentUser();
      if (!u) return setState("noauth");
      setState(hasPermission(u, perm) ? "ok" : "denied");
    })();
  }, [perm]);
  if (state === "loading") return null;
  if (state === "noauth") return <Navigate to="/auth" replace />;
  if (state === "denied")
    return (
      <div className="max-w-md mx-auto glass-card rounded-2xl p-8 text-center mt-10">
        <ShieldAlert className="w-12 h-12 mx-auto text-destructive mb-3" />
        <h2 className="text-xl font-extrabold mb-2">{t("accessDenied")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("noPermissionMessage")}
        </p>
      </div>
    );
  return <>{children}</>;
}
