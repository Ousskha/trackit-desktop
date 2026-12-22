import { useCallback } from "react";
import { useLocation, useNavigate, useSearchParams } from "@/lib/router";

/**
 * The `?open=` deep-link target of the current page. `done()` removes it from the address
 * (replace, no history entry) once the page has opened the record, so a refresh or a
 * back/forward does not reopen it.
 */
export function useOpenParam(): { target: string | null; done: () => void } {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const loc = useLocation();
  const target = params.get("open");
  const done = useCallback(() => {
    const next = new URLSearchParams(loc.search);
    next.delete("open");
    const qs = next.toString();
    nav(`${loc.pathname}${qs ? `?${qs}` : ""}`, { replace: true });
  }, [nav, loc.pathname, loc.search]);
  return { target, done };
}
