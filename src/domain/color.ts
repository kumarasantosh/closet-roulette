// Garment colour from real pixels (spec §9.4): cluster in CIELAB, merge close
// clusters by ΔE, drop tiny ones, then name each by the nearest colour family.
import { COLORS } from './catalog';

type Lab = [number, number, number];

function srgbToLinear(c: number) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function rgbToLab(r: number, g: number, b: number): Lab {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function hexToLab(hex: string): Lab {
  const n = parseInt(hex.slice(1), 16);
  return rgbToLab((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/** CIEDE2000 colour difference. */
export function deltaE2000(a: Lab, b: Lab): number {
  const [L1, a1, b1] = a;
  const [L2, a2, b2] = b;
  const rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = a1 * (1 + G), a2p = a2 * (1 + G);
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (x: number, y: number) => {
    if (x === 0 && y === 0) return 0;
    const v = Math.atan2(y, x) / rad;
    return v < 0 ? v + 360 : v;
  };
  const h1p = h(a1p, b1), h2p = h(a2p, b2);
  const dL = L2 - L1, dC = C2p - C1p;
  let dh = 0;
  if (C1p * C2p !== 0) {
    dh = h2p - h1p;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh / 2) * rad);
  const Lm = (L1 + L2) / 2, Cmp = (C1p + C2p) / 2;
  let hm = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hm += h1p + h2p < 360 ? 360 : -360;
    hm /= 2;
  }
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
  const Sc = 1 + 0.045 * Cmp, Sh = 1 + 0.015 * Cmp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}

const FAMILY_LABS = COLORS.map((c) => ({ id: c.id, lab: hexToLab(c.hex) }));

export function nearestFamily(lab: Lab): string {
  let best = FAMILY_LABS[0];
  let d = Infinity;
  for (const f of FAMILY_LABS) {
    const e = deltaE2000(lab, f.lab);
    if (e < d) {
      d = e;
      best = f;
    }
  }
  return best.id;
}

export type ColorCluster = { family: string; hex: string; share: number; lab: Lab };

/** k-means (k=5, k-means++ seeding, fixed seed) on flat [r,g,b,...] pixels. */
export function clusterColors(pixels: number[], k = 5): ColorCluster[] {
  const n = Math.floor(pixels.length / 3);
  if (n < 10) return [];
  const pts: Lab[] = [];
  const rgb: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const r = pixels[i * 3], g = pixels[i * 3 + 1], b = pixels[i * 3 + 2];
    rgb.push([r, g, b]);
    pts.push(rgbToLab(r, g, b));
  }
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const d2 = (p: Lab, q: Lab) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  const centers: Lab[] = [pts[Math.floor(rand() * n)]];
  while (centers.length < Math.min(k, n)) {
    const dists = pts.map((p) => Math.min(...centers.map((c) => d2(p, c))));
    const total = dists.reduce((a, b) => a + b, 0) || 1;
    let r = rand() * total;
    let idx = 0;
    while (r > dists[idx] && idx < n - 1) r -= dists[idx++];
    centers.push(pts[idx]);
  }
  const assign = new Array(n).fill(0);
  for (let iter = 0; iter < 12; iter++) {
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = d2(pts[i], centers[c]);
        if (d < bd) { bd = d; best = c; }
      }
      assign[i] = best;
    }
    for (let c = 0; c < centers.length; c++) {
      let L = 0, A = 0, B = 0, m = 0;
      for (let i = 0; i < n; i++) if (assign[i] === c) { L += pts[i][0]; A += pts[i][1]; B += pts[i][2]; m++; }
      if (m) centers[c] = [L / m, A / m, B / m];
    }
  }
  type C = { lab: Lab; count: number; r: number; g: number; b: number };
  let clusters: C[] = centers.map((lab, c) => {
    let count = 0, r = 0, g = 0, b = 0;
    for (let i = 0; i < n; i++) if (assign[i] === c) { count++; r += rgb[i][0]; g += rgb[i][1]; b += rgb[i][2]; }
    return { lab, count, r: count ? r / count : 0, g: count ? g / count : 0, b: count ? b / count : 0 };
  }).filter((c) => c.count > 0);
  // Merge clusters that look the same (ΔE2000 < 8).
  clusters.sort((a, b) => b.count - a.count);
  const merged: C[] = [];
  for (const c of clusters) {
    const into = merged.find((m) => deltaE2000(m.lab, c.lab) < 8);
    if (into) {
      const t = into.count + c.count;
      into.lab = [(into.lab[0] * into.count + c.lab[0] * c.count) / t, (into.lab[1] * into.count + c.lab[1] * c.count) / t, (into.lab[2] * into.count + c.lab[2] * c.count) / t];
      into.r = (into.r * into.count + c.r * c.count) / t;
      into.g = (into.g * into.count + c.g * c.count) / t;
      into.b = (into.b * into.count + c.b * c.count) / t;
      into.count = t;
    } else merged.push({ ...c });
  }
  clusters = merged.filter((c) => c.count / n >= 0.06).sort((a, b) => b.count - a.count);
  const hex = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return clusters.map((c) => ({
    family: nearestFamily(c.lab),
    hex: `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`,
    share: c.count / n,
    lab: c.lab,
  }));
}

/** Distinct families, dominant first, max 3 (what the item stores). */
export function familiesOf(clusters: ColorCluster[]): string[] {
  const out: string[] = [];
  clusters.forEach((c, i) => {
    // The dominant colour always counts; secondary ones need a real share (shadows, seams and edges don't).
    if ((i === 0 || c.share >= 0.12) && !out.includes(c.family)) out.push(c.family);
  });
  return out.slice(0, 3);
}

/** Pattern hint: plain garments rarely have 3+ big clusters (§9.4 step 5). */
export function looksPatterned(clusters: ColorCluster[]) {
  return clusters.filter((c) => c.share > 0.15).length >= 3;
}

/**
 * No mask available: estimate the background from the border ring and drop
 * pixels close to it (ΔE2000 < 8) before clustering what's left.
 */
export function clusterWithoutMask(pixels: number[], border: number[]): ColorCluster[] {
  const bg = clusterColors(border, 3).filter((c) => c.share > 0.15);
  if (!bg.length) return clusterColors(pixels);
  const kept: number[] = [];
  for (let i = 0; i + 2 < pixels.length; i += 3) {
    const lab = rgbToLab(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (bg.every((b) => deltaE2000(lab, b.lab) >= 8)) kept.push(pixels[i], pixels[i + 1], pixels[i + 2]);
  }
  // If almost everything matched the background, the photo is mostly backdrop; fall back.
  return kept.length >= pixels.length * 0.08 ? clusterColors(kept) : clusterColors(pixels);
}
