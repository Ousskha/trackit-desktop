import { Package } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared catalog image — the single rule for every product/category image.
 *
 * Uploads are standardised in `lib/image.ts` (`fileToProductImage`): a square
 * pure-white canvas of fixed size with the whole product fitted inside. Every
 * frame here is therefore square, white, and shows the complete photo with
 * `object-contain` — no cropping, no stretching, identical frames everywhere.
 * Use `frame` only for a deliberate exception (e.g. a wide banner).
 */
export default function CatalogImage({
  src,
  alt,
  className,
  iconSize = "w-7 h-7",
  rounded = "rounded-lg",
  frame = "aspect-square",
}: {
  src?: string;
  alt: string;
  className?: string;
  iconSize?: string;
  rounded?: string;
  frame?: string;
}) {
  if (src) {
    return (
      <div className={cn("w-full overflow-hidden bg-white", frame, rounded, className)}>
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="block w-full h-full object-contain object-center"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "w-full flex items-center justify-center bg-secondary",
        frame,
        rounded,
        className,
      )}
    >
      <Package className={cn(iconSize, "text-muted-foreground")} />
    </div>
  );
}
