import { cn } from "@/lib/utils";

/**
 * Shared empty state — consistent across every page.
 * Uses glass-card with centered icon + message.
 */
export default function EmptyState({
  icon: Icon,
  text,
  className,
}: {
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  className?: string;
}) {
  return (
    <div className={cn("glass-card rounded-2xl p-10 text-center", className)}>
      <Icon className="w-12 h-12 mx-auto text-muted-foreground mb-3" />
      <p className="text-muted-foreground">{text}</p>
    </div>
  );
}
