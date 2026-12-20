import TrackitLogo from "./TrackitLogo";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/splash";

export default function Splash({ message }: { message?: string }) {
  const { t } = useT(dict);
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center"
         style={{ background: "var(--gradient-bg)" }}>
      <div className="vf-splash-logo">
        <div className="brand-mark rounded-3xl p-1">
          <TrackitLogo size={88} />
        </div>
      </div>
      <h1 className="mt-6 text-3xl font-extrabold gradient-text tracking-wide">Trackit</h1>
      <p className="text-sm text-muted-foreground mt-1">{t("tagline")}</p>
      <div className="mt-8 w-10 h-10 rounded-full border-4 border-muted vf-splash-ring" />
      <p className="mt-4 text-xs text-muted-foreground">{message || t("loading")}</p>
    </div>
  );
}
