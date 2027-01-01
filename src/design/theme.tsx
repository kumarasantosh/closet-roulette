import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { brand, darkPalette, palette, type Band } from './tokens';

export type Theme = {
  dark: boolean;
  paper: string;
  paper2: string;
  ink: string;
  ink2: string;
  mute: string;
  line: string;
  /** The dark stage sheet. Always dark in both modes. */
  stage: string;
  stageText: string;
  /** Stable brand accent in every weather band and colour scheme. */
  accent: string;
  band: Band;
  onAccent: string;
};

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ band, children }: { band: Band; children: ReactNode }) {
  const dark = false;
  const value = useMemo<Theme>(() => {
    const p = dark ? darkPalette : palette;
    return {
      dark,
      ...p,
      stage: dark ? '#1C1C1C' : palette.ink,
      stageText: palette.paper,
      accent: brand.yellow,
      band,
      onAccent: palette.ink,
    };
  }, [dark, band]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('useTheme outside ThemeProvider');
  return t;
}
