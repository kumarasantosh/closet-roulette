import { CATEGORIES, COLORS } from './catalog';
import type { VisionLabel } from '../../modules/closet-vision';

const CATEGORY_LABELS: [RegExp, string][] = [
  [/\b(t[ -]?shirt|tee shirt|jersey|polo shirt)\b/, 'tshirt'],
  [/\b(blouse)\b/, 'blouse'],
  [/\b(kurta|tunic)\b/, 'kurta'],
  [/\b(cardigan)\b/, 'cardigan'],
  [/\b(hoodie|sweatshirt|pullover|sweater)\b/, 'sweater'],
  [/\b(blazer|suit coat)\b/, 'blazer'],
  [/\b(coat|overcoat|trench coat)\b/, 'coat'],
  [/\b(jacket|bomber)\b/, 'jacket'],
  [/\b(jean|denim)\b/, 'jeans'],
  [/\b(trouser|pants)\b/, 'trousers'],
  [/\b(shorts)\b/, 'shorts'],
  [/\b(skirt)\b/, 'skirt'],
  [/\b(dress|gown)\b/, 'dress'],
  [/\b(jumpsuit|overall)\b/, 'jumpsuit'],
  [/\b(running shoe|sneaker|trainer)\b/, 'sneakers'],
  [/\b(sandal|flip flop)\b/, 'sandals'],
  [/\b(boot)\b/, 'boots'],
  [/\b(loafer)\b/, 'loafers'],
  [/\b(shoe|footwear)\b/, 'shoes'],
  [/\b(sunglasses|sunglass)\b/, 'sunglasses'],
  [/\b(scarf)\b/, 'scarf'],
  [/\b(cap|baseball hat)\b/, 'cap'],
  [/\b(handbag|backpack|purse|bag)\b/, 'bag'],
];

export function categorySuggestions(labels: VisionLabel[]): string[] {
  const ranked = new Map<string, number>();
  for (const { label, confidence } of labels) {
    if (confidence < 0.04) continue;
    const normalized = label.toLowerCase().replace(/[_-]+/g, ' ');
    const match = CATEGORY_LABELS.find(([pattern]) => pattern.test(normalized));
    if (match && CATEGORIES.some((category) => category.id === match[1])) {
      ranked.set(match[1], Math.max(ranked.get(match[1]) ?? 0, confidence));
    }
  }
  return [...ranked].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
}

/** Maps a few local RGB samples to the app's palette using perceptual Lab distance. */
export function colorFamiliesFromPixels(pixels: number[], border: number[] = [], ignoreFlatBorder = false): string[] {
  if (pixels.length < 3) return [];
  const background = ignoreFlatBorder ? flatBorderColor(border) : null;
  const counts = new Map<string, number>();
  let considered = 0;
  for (let i = 0; i + 2 < pixels.length; i += 3) {
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    if (background && rgbDistance(rgb, background) < 24) continue;
    const family = nearestFamily(rgb);
    counts.set(family, (counts.get(family) ?? 0) + 1);
    considered++;
  }
  if (!considered) return [];
  return [...counts]
    .filter(([, count]) => count / considered >= 0.035)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => id);
}

function flatBorderColor(border: number[]): number[] | null {
  const n = Math.floor(border.length / 3);
  if (n < 8) return null;
  const mean = [0, 0, 0];
  for (let i = 0; i + 2 < border.length; i += 3) {
    mean[0] += border[i]; mean[1] += border[i + 1]; mean[2] += border[i + 2];
  }
  mean[0] /= n; mean[1] /= n; mean[2] /= n;
  let spread = 0;
  for (let i = 0; i + 2 < border.length; i += 3) spread += rgbDistance([border[i], border[i + 1], border[i + 2]], mean);
  return spread / n < 22 ? mean : null;
}

function nearestFamily(rgb: number[]): string {
  const lab = toLab(rgb);
  let best = COLORS[0].id;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const color of COLORS) {
    const hex = color.hex.slice(1);
    const candidate = toLab([0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16)));
    const distance = Math.hypot(lab[0] - candidate[0], lab[1] - candidate[1], lab[2] - candidate[2]);
    if (distance < bestDistance) { bestDistance = distance; best = color.id; }
  }
  return best;
}

function toLab(rgb: number[]): [number, number, number] {
  const linear = rgb.map((value) => {
    const channel = Math.max(0, Math.min(255, value)) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const x = (linear[0] * 0.4124564 + linear[1] * 0.3575761 + linear[2] * 0.1804375) / 0.95047;
  const y = (linear[0] * 0.2126729 + linear[1] * 0.7151522 + linear[2] * 0.072175) / 1;
  const z = (linear[0] * 0.0193339 + linear[1] * 0.119192 + linear[2] * 0.9503041) / 1.08883;
  const f = (n: number) => n > 0.0088564517 ? Math.cbrt(n) : 7.787037 * n + 16 / 116;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function rgbDistance(a: number[], b: number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
