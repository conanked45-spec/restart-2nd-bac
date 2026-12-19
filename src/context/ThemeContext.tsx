import React, { createContext, useContext, useEffect, useState } from "react";
import { storage } from "../utils/format.ts";

interface ThemeContextValue {
  light: boolean;
  toggleTheme: () => void;
  setLight: (next: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  light: false,
  toggleTheme: () => {},
  setLight: () => {},
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [light, setLightState] = useState<boolean>(() => Boolean(storage.get("c15v2_theme", 0)));

  useEffect(() => {
    document.body.classList.toggle("lt", light);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", light ? "#eff7fc" : "#08182c");
    }
    storage.set("c15v2_theme", light ? 1 : 0);
  }, [light]);

  const toggleTheme = () => setLightState((prev) => !prev);

  return (
    <ThemeContext.Provider value={{ light, toggleTheme, setLight: setLightState }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  return useContext(ThemeContext);
}
