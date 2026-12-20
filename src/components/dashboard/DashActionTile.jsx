import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";
const c = {
  tile: "border-primary/30 bg-primary/10 hover:bg-primary/15 hover:border-primary/50",
  icon: "bg-primary text-primary-foreground",
  label: "text-primary",
  sub: "text-muted-foreground",
};

/**
 * One dashboard action tile. Icon tile, label, subtitle.
 */
export default function DashActionTile({ to, onClick, icon: Icon, label, sub }) {
  const inner = (
    <>
      <span className={cn("w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0", c.icon)}>
        <Icon className="w-[18px] h-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[13px] font-semibold truncate", c.label)}>{label}</span>
        {sub && <span className={cn("block text-[11px] truncate", c.sub)}>{sub}</span>}
      </span>
    </>
  );

  const classes = cn(
    "flex items-center gap-3 w-full text-start rounded-xl border px-3 py-2.5 transition-colors min-w-0",
    c.tile,
  );

  if (to) {
    return (
      <Link to={to} className={classes}>
        {inner}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={classes}>
      {inner}
    </button>
  );
}