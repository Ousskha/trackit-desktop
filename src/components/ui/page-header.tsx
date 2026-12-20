import { cn } from "@/lib/utils";

/**
 * Shared page header — eyebrow, title, subtitle and action slot.
 * Consistent hierarchy across every page: small uppercase context line,
 * large tight headline, quiet supporting copy, actions on the far side.
 */
export default function PageHeader({
  title,
  subtitle,
  eyebrow,
  action,
  titleExtra,
  subtitleExtra,
  className,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  action?: React.ReactNode;
  titleExtra?: React.ReactNode;
  subtitleExtra?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-2xl lg:text-[28px] font-semibold leading-tight tracking-tight truncate min-w-0">
            {title}
          </h1>
          {titleExtra}
        </div>
        {(subtitle || subtitleExtra) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-1.5">
            {subtitle && <p className="text-muted-foreground text-sm truncate">{subtitle}</p>}
            {subtitleExtra}
          </div>
        )}
      </div>
      {action && <div className="flex gap-2 shrink-0 flex-wrap">{action}</div>}
    </div>
  );
}
