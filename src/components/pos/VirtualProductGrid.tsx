import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Product } from "@/lib/db";

export type TileSize = "big" | "medium" | "petit";

/**
 * Row height and minimum tile width per tile size (must match ProductTile content).
 * - big:    the Products catalogue tile (square image, name + price below).
 * - medium: the larger standard Sales/Purchases tile.
 * - petit:  the standard Sales/Purchases tile.
 */
const SIZE_CONFIG: Record<TileSize, { rowHeight: number; minTile: number }> = {
  big: { rowHeight: 300, minTile: 170 },
  medium: { rowHeight: 252, minTile: 150 },
  petit: { rowHeight: 196, minTile: 120 },
};

const OVERSCAN_ROWS = 2;

/**
 * Windowed product grid: only the rows near the viewport are mounted, so
 * scrolling stays fast even with thousands of products on a 2GB machine.
 * The scroll container is the nearest scrollable ancestor (the POS left pane).
 * Column count is derived from the real pane width so rows always align.
 */
export default function VirtualProductGrid({
  products,
  tileSize,
  renderTile,
}: {
  products: Product[];
  tileSize: TileSize;
  renderTile: (product: Product) => ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);
  const [width, setWidth] = useState(0);

  const { rowHeight, minTile } = SIZE_CONFIG[tileSize];
  const gap = 12;

  const findScroller = () => {
    let scroller: HTMLElement | null = hostRef.current?.parentElement ?? null;
    while (
      scroller &&
      !(scroller.scrollHeight > scroller.clientHeight && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))
    ) {
      scroller = scroller.parentElement;
    }
    return scroller;
  };

  // Track the scroll position of the nearest scrollable ancestor.
  useEffect(() => {
    const scroller = findScroller();
    if (!scroller) return;
    const update = () => {
      setScrollTop(scroller.scrollTop);
      setViewportHeight(scroller.clientHeight || 600);
    };
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", update);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track host width so the column count adapts to the real pane width.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const ro = new ResizeObserver(() => setWidth(host.clientWidth));
    ro.observe(host);
    setWidth(host.clientWidth);
    return () => ro.disconnect();
  }, []);

  const effCols = width > 0 ? Math.max(1, Math.floor((width + gap) / (minTile + gap))) : 3;
  const effRows = Math.ceil(products.length / effCols);
  const effHeight = effRows * rowHeight;

  const startRow = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN_ROWS);
  const endRow = Math.min(
    effRows - 1,
    Math.ceil((scrollTop + viewportHeight) / rowHeight) + OVERSCAN_ROWS,
  );
  const startIdx = startRow * effCols;
  const endIdx = Math.min(products.length, (endRow + 1) * effCols);
  const visible = products.slice(startIdx, endIdx);

  return (
    <div ref={hostRef} style={{ height: effHeight, position: "relative" }}>
      <div
        className="grid"
        style={{
          gap,
          gridTemplateColumns: `repeat(${effCols}, minmax(0, 1fr))`,
          position: "absolute",
          top: startRow * rowHeight,
          insetInlineStart: 0,
          insetInlineEnd: 0,
        }}
      >
        {visible.map((p) => renderTile(p))}
      </div>
    </div>
  );
}
