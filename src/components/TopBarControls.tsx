import { useState } from "react";
import { Settings as SettingsIcon, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/LanguageProvider";
import SettingsWindow from "@/components/SettingsWindow";
import NotificationsMenu from "@/components/NotificationsMenu";

/**
 * Top-bar icon cluster: Settings (opens the Windows-style settings
 * window with appearance + language), Notifications, and Logout.
 * Theme/language icons were removed from here — they now live
 * inside the settings window.
 */
export default function TopBarControls({ onLogout }: { onLogout: () => void }) {
  const { t } = useLanguage();
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="flex items-center gap-1 shrink-0">
      <Button
        size="icon"
        variant="ghost"
        onClick={() => setSettingsOpen(true)}
        title={t("settings")}
        aria-label={t("settings")}
        className="h-9 w-9"
      >
        <SettingsIcon className="w-4 h-4" />
      </Button>

      <NotificationsMenu />

      <Button
        size="icon"
        variant="ghost"
        onClick={onLogout}
        title={t("logout")}
        aria-label={t("logout")}
        className="h-9 w-9"
      >
        <LogOut className="w-4 h-4" />
      </Button>

      <SettingsWindow open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}
