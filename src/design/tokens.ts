// Yellow / black editorial system. Weather colours remain semantic swatches.
import { Easing } from 'react-native-reanimated';

export const brand = { yellow: '#FFC42E', soft: '#FFF0C2', black: '#17130E' };

export const palette = {
  paper: '#FFFDF9',
  paper2: '#F5F0E6',
  ink: '#17130E',
  ink2: '#262019',
  mute: '#6F685C', // 5.4:1 on paper, 4.8:1 on paper2
  line: '#E5DDCD',
};

export const darkPalette = {
  paper: '#111111',
  paper2: '#1C1C1C',
  ink: '#FFFFFF',
  ink2: '#2A2A2A',
  mute: '#A39F96',
  line: '#2E2E2E',
};

export type Band = 'frost' | 'mint' | 'butter' | 'peach' | 'bubble' | 'rain';

export const accents: Record<Band, string> = {
  frost: '#B8D8F2',
  mint: '#8FE3C0',
  butter: '#F5DC7A',
  peach: '#F7B59A',
  bubble: '#F5A8D0',
  rain: '#9FB7C9',
};

export const bandLabel: Record<Band, string> = {
  frost: 'frosty',
  mint: 'crisp',
  butter: 'mild',
  peach: 'warm',
  bubble: 'hot',
  rain: 'rainy',
};

export function bandFor(feelsLike: number, rainRisk: number): Band {
  if (rainRisk >= 50) return 'rain';
  if (feelsLike <= 5) return 'frost';
  if (feelsLike <= 14) return 'mint';
  if (feelsLike <= 23) return 'butter';
  if (feelsLike <= 30) return 'peach';
  return 'bubble';
}

export const fonts = {
  display: 'Jost_400Regular',
  displayItalic: 'Jost_400Regular',
  body: 'Jost_400Regular',
  bold: 'Jost_500Medium',
  heavy: 'Jost_400Regular',
  mono: 'Jost_400Regular',
  hand: 'Jost_400Regular',
};

export const type = {
  display: { fontFamily: fonts.display, fontSize: 64, lineHeight: 68 },
  h1: { fontFamily: fonts.heavy, fontSize: 32, lineHeight: 34, letterSpacing: 0, textTransform: 'uppercase' as const },
  h2: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 26, letterSpacing: 0, textTransform: 'uppercase' as const },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18 },
  micro: { fontFamily: fonts.mono, fontSize: 11, lineHeight: 14, letterSpacing: 0.9, textTransform: 'uppercase' as const },
  hand: { fontFamily: fonts.hand, fontSize: 19, lineHeight: 21 },
};

export const radius = { chip: 999, card: 28, sheet: 36, sticker: 20 };
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48, gutter: 20 };

export const springs = {
  snappy: { damping: 18, stiffness: 260, mass: 0.8 },
  bouncy: { damping: 11, stiffness: 180, mass: 1 },
  gentle: { damping: 22, stiffness: 120, mass: 1 },
  heavy: { damping: 26, stiffness: 90, mass: 1.4 },
  swing: { damping: 6, stiffness: 120, mass: 1 },
  wobble: { damping: 8, stiffness: 300, mass: 0.6 },
} as const;

export const durations = { instant: 80, quick: 150, base: 300, draw: 600, story: 1100 };

export const easings = {
  out: Easing.bezier(0.15, 0.9, 0.25, 1),
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
};

/** JS-side cubic-bezier, for pre-computing haptic tick times from the reel easing. */
export function bezierJs(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number) => {
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      const d = dx(t);
      if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(Math.min(1, Math.max(0, t)));
  };
}
export const outJs = bezierJs(0.15, 0.9, 0.25, 1);
