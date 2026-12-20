import { cn } from "@/lib/utils";

type IconType = React.ComponentType<{ className?: string }>;

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: IconType;
  count?: number;
};

/**
 * Segmented control — replaces loose tab pills.
 * Quiet track, active option in solid ink. Scrolls horizontally on small screens.
 */
export default function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: SegmentedOption<T>[];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-0.5 rounded-xl border border-border bg-secondary/60 p-1 max-w-full overflow-x-auto",
        className,
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={cn(
              "h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {Icon && <Icon className="w-3.5 h-3.5" />}
            {o.label}
            {typeof o.count === "number" && (
              <span
                className={cn(
                  "num text-[10px] rounded px-1 py-0.5 leading-none",
                  active ? "bg-background/20" : "bg-background/60",
                )}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
