import { cn } from "@/lib/utils";

/**
 * Shared filter chip — pill-shaped, consistent across every page.
 * Active state uses primary color (or destructive when danger=true).
 */
export default function FilterChip({
  active,
  onClick,
  children,
  danger,
  className,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "px-3 h-8 rounded-full text-xs font-bold transition border whitespace-nowrap inline-flex items-center gap-1",
        active
          ? danger
            ? "bg-destructive text-destructive-foreground border-destructive"
            : "bg-primary text-primary-foreground border-primary"
          : "bg-secondary/60 border-border hover:bg-secondary",
        className,
      )}
    >
      {children}
    </button>
  );
}
