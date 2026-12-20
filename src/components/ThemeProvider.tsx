import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from "react";

export type Theme = "dark" | "light";

interface ThemeCtx {
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggle: () => void;
}

const Ctx = createContext<ThemeCtx>({ theme: "dark", setTheme: () => {}, toggle: () => {} });

const STORAGE_KEY = "vf-theme";

function applyTheme(t: Theme) {
  const root = document.documentElement;
  if (t === "light") root.classList.add("light");
  else root.classList.remove("light");
  try { localStorage.setItem(STORAGE_KEY, t); } catch {}
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Start from the server-rendered default ("dark") so the first client
  // render matches the server HTML exactly, then sync the persisted theme
  // after mount. The inline head script already applied the correct class
  // before paint, so there is no flash.
  const [theme, setThemeState] = useState<Theme>("dark");

  useEffect(() => {
    try {
      const v = localStorage.getItem(STORAGE_KEY) as Theme | null;
      if (v === "light" || v === "dark") setThemeState(v);
    } catch {}
  }, []);

  useEffect(() => { applyTheme(theme); }, [theme]);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);
  const toggle = useCallback(() => setThemeState((p) => (p === "dark" ? "light" : "dark")), []);

  return <Ctx.Provider value={{ theme, setTheme, toggle }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
