import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";

type IconType = React.ComponentType<{ className?: string }>;

/**
 * KPI tile — the single summary unit used across the app.
 * Label (small caps), oversized tabular value, optional hint and icon.
 * `inverse` turns the tile into the ink block used for the headline metric.
 */
export default function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  to,
  onClick,
  active,
  inverse,
  compact,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: IconType;
  to?: string;
  onClick?: () => void;
  active?: boolean;
  inverse?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p
          className={cn(
            "text-[11px] font-medium leading-tight",
            inverse ? "text-primary-foreground/70" : "text-muted-foreground",
          )}
        >
          {label}
        </p>
        {Icon && (
          <span
            className={cn(
              "rounded-lg inline-flex items-center justify-center shrink-0",
            compact ? "w-7 h-7" : "w-8 h-8",
              inverse
                ? "bg-primary-foreground/15 text-primary-foreground"
                : "bg-primary/10 text-primary",
            )}
          >
            <Icon className="w-4 h-4" />
          </span>
        )}
      </div>
      <p
        className={cn(
          "num leading-none font-semibold tracking-tight truncate",
          compact ? "text-[19px] mt-2" : "text-[26px] mt-3",
        )}
      >
        {value}
      </p>
      {hint && (
        <p
          className={cn(
            "mt-2 truncate",
            compact ? "text-[10px]" : "text-[11px]",
            inverse ? "text-primary-foreground/60" : "text-muted-foreground",
          )}
        >
          {hint}
        </p>
      )}
    </>
  );

  const classes = cn(
    "block text-start rounded-2xl border transition-colors min-w-0",
    compact ? "p-3" : "p-4",
    inverse
      ? "bg-primary text-primary-foreground border-primary"
      : "bg-card border-border",
    !inverse && (to || onClick) && "hover:border-primary/40",
    active && !inverse && "border-primary ring-1 ring-primary",
    className,
  );

  if (to) {
    return (
      <Link to={to} className={classes}>
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {inner}
      </button>
    );
  }
  return <div className={classes}>{inner}</div>;
}
