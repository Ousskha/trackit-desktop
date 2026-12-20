import { useState } from "react";
import { EDITABLE_DOC_FIELDS, getDocFieldPrefs, saveDocFieldPrefs, defaultDocFieldPrefs, type DocFieldPrefs } from "@/lib/doc-fields";
import { Button } from "@/components/ui/button";
import { RotateCcw, Eye } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/components/LanguageProvider";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/settings";

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between w-full py-2 px-1 hover:bg-secondary/50 rounded-lg transition"
    >
      <span className="text-sm font-medium text-start">{label}</span>
      <span className={`relative w-9 h-5 rounded-full shrink-0 ${checked ? "bg-primary" : "bg-muted"}`}>
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow ${checked ? "end-0.5" : "start-0.5"}`} />
      </span>
    </button>
  );
}

export default function DocFieldsSettings() {
  const { t: tUi } = useLanguage();
  const { t } = useT(dict);
  const [prefs, setPrefs] = useState<DocFieldPrefs>(getDocFieldPrefs());

  const update = (key: keyof DocFieldPrefs, value: boolean) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      saveDocFieldPrefs(next);
      return next;
    });
  };

  const reset = () => {
    const def = defaultDocFieldPrefs();
    setPrefs(def);
    saveDocFieldPrefs(def);
    toast.success(t("saved"));
  };

  return (
    <section className="surface p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-sm flex items-center gap-2">
          <Eye className="w-4 h-4 text-primary" />
          {tUi("docFieldSettings")}
        </h2>
        <Button variant="secondary" size="sm" onClick={reset} aria-label="reset">
          <RotateCcw className="w-3.5 h-3.5" />
        </Button>
      </div>
      <div className="grid sm:grid-cols-2 gap-x-4">
        {EDITABLE_DOC_FIELDS.map((key) => (
          <ToggleRow key={key} label={tUi(key as any)} checked={prefs[key]} onChange={(v) => update(key, v)} />
        ))}
      </div>
    </section>
  );
}
