import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  Link as RouterLink,
  Outlet,
  useLocation as useRouterLocation,
  useNavigate as useRouterNavigate,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";

/** Split a react-router style target ("/catalog?tab=products") into path + search object. */
function splitTo(to) {
  const raw = String(to ?? "/");
  const [path, qs] = raw.split("?");
  const search = qs ? Object.fromEntries(new URLSearchParams(qs)) : undefined;
  return { path: path || "/", search };
}

export { Outlet };

export function useLocation() {
  const location = useRouterLocation();
  const { pathname, searchStr, hash } = location;
  // Stable identity per URL so effects depending on it do not re-run every render.
  return useMemo(
    () => ({ pathname, search: searchStr ?? "", hash: hash ?? "", state: location.state }),
    [pathname, searchStr, hash, location.state],
  );
}

export function useNavigate() {
  const navigate = useRouterNavigate();
  const location = useRouterLocation();
  const navigateRef = useRef(navigate);
  const pathRef = useRef(location.pathname);
  navigateRef.current = navigate;
  pathRef.current = location.pathname;

  // Stable identity, exactly like react-router's useNavigate.
  return useCallback((to, options = {}) => {
    if (typeof to === "number") {
      if (to < 0) window.history.back();
      else window.history.forward();
      return;
    }
    const { path, search } = splitTo(to);
    return navigateRef.current({
      to: path || pathRef.current,
      search: search ?? {},
      replace: options.replace,
    });
  }, []);
}

export function Link({ to, replace, ...rest }) {
  const { path, search } = splitTo(to);
  return <RouterLink to={path} search={search} replace={replace} {...rest} />;
}

export function NavLink({ to, end, className, style, children, ...rest }) {
  const { path, search } = splitTo(to);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isActive = end ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);

  return (
    <RouterLink
      to={path}
      search={search}
      activeOptions={{ exact: !!end }}
      className={typeof className === "function" ? className({ isActive, isPending: false }) : className}
      style={typeof style === "function" ? undefined : style}
      {...rest}
    >
      {typeof children === "function" ? children({ isActive }) : children}
    </RouterLink>
  );
}

export function Navigate({ to, replace = false }) {
  const navigate = useRouterNavigate();
  const { path, search } = splitTo(to);
  const key = JSON.stringify(search ?? {});
  const target = path;
  const replaceFlag = replace;
  useEffect(() => {
    navigate({ to: target, search: search ?? {}, replace: replaceFlag });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, key, replaceFlag]);
  return null;
}

export function useSearchParams() {
  const search = useSearch({ strict: false });
  const navigate = useRouterNavigate();
  const location = useRouterLocation();
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;

  const key = JSON.stringify(search ?? {});
  const params = useMemo(() => {
    const next = new URLSearchParams();
    Object.entries(search ?? {}).forEach(([name, value]) => {
      if (value === undefined || value === null || value === "") return;
      if (Array.isArray(value)) value.forEach((v) => next.append(name, String(v)));
      else next.set(name, String(value));
    });
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const setSearchParams = useCallback(
    (next, options = {}) => {
      const obj =
        next instanceof URLSearchParams
          ? Object.fromEntries(next.entries())
          : next && typeof next === "object"
            ? next
            : {};
      navigate({ to: pathRef.current, search: obj, replace: options.replace });
    },
    [navigate],
  );

  return [params, setSearchParams];
}