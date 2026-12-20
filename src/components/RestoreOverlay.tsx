import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { isRestoreMode, subscribeRestoreMode } from "@/lib/restore-mode";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/restore-overlay";

type Phase = "validating" | "restoring" | "migrating" | "finalizing" | "success" | "failed" | "idle";

let currentPhase: Phase = "idle";
const phaseListeners = new Set<(p: Phase) => void>();

export function setRestorePhase(p: Phase): void {
  currentPhase = p;
  phaseListeners.forEach((l) => l(p));
}

export default function RestoreOverlay() {
  const { t } = useT(dict);
  const [active, setActive] = useState(isRestoreMode());
  const [phase, setPhase] = useState<Phase>(currentPhase);

  useEffect(() => {
    const unsub = subscribeRestoreMode((a) => {
      flushSync(() => setActive(a));
    });
    const phaseCb = (p: Phase) => flushSync(() => setPhase(p));
    phaseListeners.add(phaseCb);
    return () => {
      unsub();
      phaseListeners.delete(phaseCb);
    };
  }, []);

  if (!active) return null;

  const labels: Record<Phase, string> = {
    idle: t("restoring"),
    validating: t("validating"),
    restoring: t("restoring"),
    migrating: t("migrating"),
    finalizing: t("finalizing"),
    success: t("success"),
    failed: t("failed"),
  };

  const showSpinner = phase !== "success" && phase !== "failed";

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-background/95 backdrop-blur-md">
      <div className="flex flex-col items-center gap-4 max-w-sm px-6 text-center">
        {phase === "failed" ? (
          <AlertCircle className="w-16 h-16 text-destructive" />
        ) : phase === "success" ? (
          <CheckCircle2 className="w-16 h-16 text-success" />
        ) : (
          <div className="w-16 h-16 rounded-full border-4 border-primary border-t-transparent animate-spin" />
        )}
        <h2 className="text-xl font-extrabold">{t("title")}</h2>
        <p className={`text-sm ${phase === "failed" ? "text-destructive" : "text-muted-foreground"}`}>
          {labels[phase]}
        </p>
        {showSpinner && (
          <div className="w-48 h-1.5 rounded-full bg-secondary overflow-hidden">
            <div className="h-full bg-primary rounded-full" style={{ width: "60%" }} />
          </div>
        )}
      </div>
    </div>
  );
}
