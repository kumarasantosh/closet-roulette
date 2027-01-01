// Outfit matching: how well a set of garments goes together (0–100) and why.
//
// Five parts, each 0–1, blended into one score:
//   colour     colour-wheel relationships between every pair of pieces, counting
//              a print's second colours as well as its main one
//   pattern    how many patterns, how loud, and whether colour ties them together
//   formality  whether the pieces share a dress code
//   style      whether the pieces share a style family
//   season     whether the pieces belong to the same weather
//
// Everything is deterministic and table driven, so it runs for thousands of
// candidate outfits per spin and can explain itself in plain words.
import { CATEGORY, COLOR, STYLES, type Slot, type Style, type Vibe } from './catalog';
import { hexToLab } from './color';
import { today } from './dates';
import { available, validSlots } from './outfit-actions';
import type { Item, OutfitSlots } from './types';

// ---------- colour tones ----------

type Tone = {
  id: string;
  label: string;
  hex: string;
  /** Lightness 0–100. */
  L: number;
  /** Chroma, roughly 0–100. */
  C: number;
  /** Hue on the painter's (red-yellow-blue) wheel, where opposites are complements. */
  h: number;
  neutral: boolean;
  achromatic: boolean;
  earth: boolean;
  pastel: boolean;
};

const EARTH = new Set(['brown', 'tan', 'khaki', 'olive', 'rust', 'mustard', 'beige', 'cream', 'burgundy']);

/** RGB hue → painter's wheel hue, so that blue sits opposite orange and red opposite green. */
const RYB_ANCHORS: [number, number][] = [[0, 0], [30, 60], [60, 120], [120, 180], [180, 210], [240, 240], [280, 300], [320, 330], [360, 360]];
function rybHue(rgbHue: number) {
  for (let i = 1; i < RYB_ANCHORS.length; i++) {
    const [x0, y0] = RYB_ANCHORS[i - 1];
    const [x1, y1] = RYB_ANCHORS[i];
    if (rgbHue <= x1) return y0 + ((rgbHue - x0) / (x1 - x0)) * (y1 - y0);
  }
  return rgbHue;
}

function toneOf(id: string, label: string, hex: string, neutral: boolean): Tone {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let hue = 0;
  if (d > 0) {
    if (max === r) hue = 60 * (((g - b) / d) % 6);
    else if (max === g) hue = 60 * ((b - r) / d + 2);
    else hue = 60 * ((r - g) / d + 4);
  }
  if (hue < 0) hue += 360;
  const [L, x, y] = hexToLab(hex);
  const C = Math.hypot(x, y);
  return { id, label, hex, L, C, h: rybHue(hue), neutral, achromatic: C < 8, earth: EARTH.has(id), pastel: !neutral && L >= 68 && C < 40 };
}

const TONES: Record<string, Tone> = Object.fromEntries(
  Object.values(COLOR).map((c) => [c.id, toneOf(c.id, c.label, c.hex, c.neutral)]),
);
const FALLBACK_TONE = TONES.grey;
const tone = (id?: string) => (id && TONES[id]) || FALLBACK_TONE;

function hueGap(a: number, b: number) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export type PairKind =
  | 'same' | 'neutral' | 'pop' | 'tonal' | 'analogous' | 'complement' | 'earth' | 'pastel'
  | 'near' | 'triad' | 'clash';

/** How two colours sit next to each other, before garment size is considered. */
function rawPair(a: Tone, b: Tone): [number, PairKind] {
  const dL = Math.abs(a.L - b.L);
  if (a.id === b.id) {
    if (a.id === 'denim') return [0.74, 'same']; // double denim in the same wash
    if (a.neutral) return [0.9, 'same'];
    return [0.84 - Math.min(0.2, a.C / 300), 'same'];
  }
  const g = hueGap(a.h, b.h);
  // Light and dark washes of the same blue read as intentional separates.
  if (g < 22 && dL >= 24 && (a.id === 'navy' || b.id === 'navy' || a.id === 'denim' || b.id === 'denim'))
    return [0.98, 'tonal'];
  if (a.neutral && b.neutral) {
    if (a.achromatic && b.achromatic) return dL >= 25 ? [1, 'neutral'] : [0.8, 'near'];
    if (a.achromatic || b.achromatic) {
      if (dL < 14) return [0.72, 'near']; // black with navy: reads as a near miss
      return [dL >= 50 ? 1 : 0.95, 'neutral'];
    }
    if (g >= 120) return [1, 'complement']; // navy or denim with tan, beige, khaki
    return dL >= 9 ? [0.92, 'tonal'] : [0.76, 'near'];
  }
  if (a.neutral || b.neutral) {
    const n = a.neutral ? a : b;
    const c = a.neutral ? b : a;
    if (n.achromatic) return [n.L < 20 || n.L > 90 ? 0.98 : 0.95, 'pop'];
    if (n.earth && c.earth) return [dL >= 12 ? 0.94 : 0.8, 'earth'];
    if (g >= 120) return [1, 'pop'];
    if (g >= 45) return [0.9, 'pop'];
    return dL >= 18 ? [0.88, 'tonal'] : [0.72, 'near'];
  }
  const loud = a.C + b.C > 95;
  if (a.earth && b.earth) return [dL >= 12 ? 0.9 : 0.8, 'earth'];
  if (g <= 22) return dL >= 18 ? [0.88, 'tonal'] : [0.7, 'near'];
  if (g <= 55) return [loud ? 0.74 : 0.84, 'analogous'];
  if (a.pastel && b.pastel) return [0.84, 'pastel'];
  if (g >= 140) return [loud ? 0.66 : 0.86, 'complement'];
  if (g >= 110) return [loud ? 0.45 : 0.58, 'triad'];
  return [loud ? 0.36 : 0.48, 'clash'];
}

// Every colour pair, worked out once.
const PAIRS: Record<string, Record<string, [number, PairKind]>> = {};
for (const a of Object.values(TONES)) {
  PAIRS[a.id] = {};
  for (const b of Object.values(TONES)) PAIRS[a.id][b.id] = rawPair(a, b);
}

/** 0–1 compatibility of two colour families, and the relationship between them. */
export function colourPair(a: string, b: string): { score: number; kind: PairKind } {
  const [score, kind] = PAIRS[tone(a).id][tone(b).id];
  return { score, kind };
}

// ---------- garments ----------

/** How much of the look each slot takes up. */
const AREA: Record<Slot, number> = { top: 0.3, bottom: 0.3, one_piece: 0.6, layer: 0.25, shoes: 0.1, accessory: 0.05 };
/** How much a colour miss in this slot is noticed. */
const NOTICE: Record<Slot, number> = { top: 1, bottom: 1, one_piece: 1, layer: 1, shoes: 0.6, accessory: 0.35 };

const slotOf = (i: Item): Slot => CATEGORY[i.category]?.slot ?? 'top';

/** Dress code of a garment type, 1 (lounge) to 5 (formal). */
const CATEGORY_FORMALITY: Record<string, number> = {
  tank: 1, tshirt: 1.5, polo: 2.5, shirt: 3.5, blouse: 3.5, kurta: 3, sweater: 3, hoodie: 1,
  cardigan: 3, blazer: 4.5, jacket: 2.5, denim_jacket: 2, coat: 4, puffer: 1.5,
  trousers: 4, jeans: 2.2, joggers: 1, shorts: 1.2, skirt: 3,
  dress: 3.5, jumpsuit: 3,
  sneakers: 1.8, shoes: 4.2, loafers: 3.5, boots: 3, sandals: 1.5, heels: 4.5,
  cap: 1, scarf: 3, sunglasses: 2.5, bag: 3,
};
const STYLE_SHIFT: Record<Style, number> = { formal: 1, classic: 0.5, preppy: 0.5, minimal: 0, ethnic: 0, boho: -0.3, street: -0.7, sporty: -1 };

/** Dress code of one piece, 1 (lounge) to 5 (formal). */
export function formalityOf(item: Item): number {
  const base = CATEGORY_FORMALITY[item.category] ?? 2.5;
  return Math.min(5, Math.max(1, base + (STYLE_SHIFT[item.style] ?? 0)));
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const pairSet = (pairs: [string, string][]) => new Set(pairs.map(([a, b]) => pairKey(a, b)));

/** Garment types that undercut each other whatever the colour. */
const TYPE_CLASHES = pairSet([
  ['joggers', 'heels'], ['joggers', 'shoes'], ['joggers', 'loafers'], ['joggers', 'blazer'],
  ['shorts', 'shoes'], ['shorts', 'coat'], ['shorts', 'puffer'], ['sandals', 'coat'], ['sandals', 'puffer'],
  ['hoodie', 'heels'], ['hoodie', 'shoes'], ['kurta', 'joggers'], ['cap', 'blazer'], ['tank', 'coat'],
]);
/** Pairings that are classics. */
const TYPE_CLASSICS = pairSet([
  ['shirt', 'trousers'], ['shirt', 'loafers'], ['tshirt', 'jeans'], ['jeans', 'sneakers'], ['kurta', 'sandals'],
  ['kurta', 'trousers'], ['dress', 'heels'], ['dress', 'sandals'], ['blazer', 'trousers'], ['blazer', 'shirt'],
  ['hoodie', 'joggers'], ['joggers', 'sneakers'], ['sweater', 'jeans'], ['jeans', 'boots'], ['denim_jacket', 'tshirt'],
  ['coat', 'boots'], ['polo', 'shorts'], ['shorts', 'sneakers'], ['skirt', 'blouse'], ['trousers', 'loafers'],
]);

// Style families: 1 = same, 0 = opposite.
const STYLE_NEAR: [Style, Style, number][] = [
  ['minimal', 'classic', 0.85], ['minimal', 'street', 0.7], ['minimal', 'preppy', 0.75], ['minimal', 'sporty', 0.6],
  ['minimal', 'formal', 0.7], ['minimal', 'boho', 0.55], ['minimal', 'ethnic', 0.55],
  ['classic', 'formal', 0.85], ['classic', 'preppy', 0.9], ['classic', 'boho', 0.5], ['classic', 'ethnic', 0.6],
  ['classic', 'street', 0.45], ['classic', 'sporty', 0.3],
  ['street', 'sporty', 0.85], ['street', 'boho', 0.5], ['street', 'preppy', 0.45], ['street', 'ethnic', 0.4], ['street', 'formal', 0.2],
  ['sporty', 'preppy', 0.4], ['sporty', 'boho', 0.3], ['sporty', 'ethnic', 0.25], ['sporty', 'formal', 0.1],
  ['ethnic', 'boho', 0.85], ['ethnic', 'preppy', 0.4], ['ethnic', 'formal', 0.55],
  ['boho', 'preppy', 0.4], ['boho', 'formal', 0.3], ['preppy', 'formal', 0.7],
];
const STYLE_FIT: Record<string, Record<string, number>> = {};
for (const s of STYLES) STYLE_FIT[s] = { [s]: 1 };
for (const [a, b, v] of STYLE_NEAR) {
  STYLE_FIT[a][b] = v;
  STYLE_FIT[b][a] = v;
}

const QUIET_PATTERNS = new Set(['striped', 'dotted']);

// ---------- the five parts ----------

/**
 * How much a piece's other colours show, next to its main colour (1). A print
 * puts its second colours on show; a plain piece only has trim or colour-blocking.
 */
const SECONDARY_SHOW = { printed: 0.4, plain: 0.2 };

/** A piece's second colours (up to two), without repeats of its main colour. */
function secondaries(item: Item): Tone[] {
  const main = tone(item.colors[0]).id;
  const out: Tone[] = [];
  for (const id of item.colors.slice(1, 3)) {
    const t = tone(id);
    if (t.id !== main && !out.some((o) => o.id === t.id)) out.push(t);
  }
  return out;
}

// Dark shoes under tailoring and brown leather with earth tones act as anchors.
// Keep this local to shoes: a brown shirt is still a sizeable block of colour.
const LEATHER_SHOES = new Set(['loafers', 'shoes', 'boots', 'heels']);
function shoeAnchor(item: Item, t: Tone) {
  return LEATHER_SHOES.has(item.category) && (t.id === 'black' || t.id === 'brown' || t.id === 'tan');
}

function mainPair(a: Item, ta: Tone, b: Item, tb: Tone): [number, PairKind] {
  const pair = PAIRS[ta.id][tb.id];
  const other = shoeAnchor(a, ta) ? tb : shoeAnchor(b, tb) ? ta : undefined;
  if (other && (other.neutral || other.earth || other.id === 'sky')) return [Math.max(0.96, pair[0]), 'neutral'];
  return pair;
}

// Pull once towards the strongest visible conflict, independent of iteration
// order. Two small details overlap less than a print and a large solid.
function piecePair(a: Item, ta: Tone, sa: Tone[], b: Item, tb: Tone, sb: Tone[]): [number, PairKind, Tone, Tone] {
  const [base, mainKind] = mainPair(a, ta, b, tb);
  let score = base, kind = mainKind, left = ta, right = tb;
  const showA = a.pattern === 'plain' ? SECONDARY_SHOW.plain : SECONDARY_SHOW.printed;
  const showB = b.pattern === 'plain' ? SECONDARY_SHOW.plain : SECONDARY_SHOW.printed;
  const check = (x: Tone, y: Tone, share: number) => {
    if (x.id === y.id) return; // repeated detail, not a competing colour block
    const [other, relation] = PAIRS[x.id][y.id];
    const pulled = base - share * (base - other);
    if (pulled < score) {
      score = pulled;
      if (other < 0.75) { kind = relation; left = x; right = y; }
    }
  };
  for (const x of sa) {
    check(x, tb, showA);
    for (const y of sb) check(x, y, showA * showB);
  }
  for (const y of sb) check(ta, y, showB);
  return [score, kind, left, right];
}

type Harmony = 'mono' | 'neutral' | 'pop' | 'tonal' | 'analogous' | 'complement' | 'earth' | 'pastel' | 'near' | 'triad' | 'clash' | 'busy';

type ColourDetail = { score: number; harmony: Harmony; lead?: Tone; second?: Tone; echo?: [Item, Item]; worst?: [Item, Item]; worstTones?: [Tone, Tone] };

function colourPart(items: Item[], vibes: Vibe[]): ColourDetail {
  const n = items.length;
  if (n < 2) return { score: 0.9, harmony: 'neutral' };
  // Canonical order also makes grouping neighbouring hues independent of
  // whether a layer came first in a report or last during search.
  items = [...items].sort((a, b) => AREA[slotOf(b)] - AREA[slotOf(a)]
    || SLOT_ORDER.indexOf(slotOf(a)) - SLOT_ORDER.indexOf(slotOf(b))
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const tones = items.map((i) => tone(i.colors[0]));
  const seconds = items.map(secondaries);
  const slots = items.map(slotOf);
  let sum = 0, weight = 0, min = 1;
  let worst: [Item, Item] | undefined;
  let worstKind: PairKind = 'neutral';
  let worstTones: [Tone, Tone] | undefined;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const [s, kind, left, right] = piecePair(items[i], tones[i], seconds[i], items[j], tones[j], seconds[j]);
      // A miss on shoes or an accessory is forgiven more than one between shirt and trousers.
      const seen = Math.min(NOTICE[slots[i]], NOTICE[slots[j]]);
      const eff = 1 - (1 - s) * seen;
      const w = AREA[slots[i]] * AREA[slots[j]];
      sum += eff * w;
      weight += w;
      if (eff < min) {
        min = eff;
        worst = [items[i], items[j]];
        worstKind = kind;
        worstTones = [left, right];
      }
    }
  let score = 0.5 * (sum / weight) + 0.5 * min;

  // Count distinct accent colours (neighbouring hues and earth tones count as one).
  const groups: { lead: Tone; area: number }[] = [];
  let neutrals = 0;
  for (let i = 0; i < n; i++) {
    const t = tones[i];
    if (t.neutral || shoeAnchor(items[i], t)) { neutrals++; continue; }
    if (slots[i] === 'accessory') continue;
    const g = groups.find((x) => hueGap(x.lead.h, t.h) <= 25 || (x.lead.earth && t.earth));
    if (g) g.area += AREA[slots[i]];
    else groups.push({ lead: t, area: AREA[slots[i]] });
  }
  // A print's second colours join the palette too, at a smaller share.
  let fromPrint = false;
  for (let i = 0; i < n; i++) {
    if (items[i].pattern === 'plain' || slots[i] === 'accessory' || slots[i] === 'shoes') continue;
    for (const t of seconds[i]) {
      if (t.neutral) continue;
      const g = groups.find((x) => hueGap(x.lead.h, t.h) <= 25 || (x.lead.earth && t.earth));
      if (g) g.area += AREA[slots[i]] * 0.4;
      else { groups.push({ lead: t, area: AREA[slots[i]] * 0.4 }); fromPrint = true; }
    }
  }
  groups.sort((a, b) => b.area - a.area);
  const relaxed = vibes.includes('Boho') || vibes.includes('Ethnic');
  let harmony: Harmony;
  if (tones.every((t) => t.id === tones[0].id) && !fromPrint) harmony = 'mono';
  else if (groups.length >= 3) {
    harmony = 'busy';
    // A print bringing the third colour is gentler than three solid colours.
    score *= relaxed ? 0.9 : fromPrint && groups.length === 3 ? 0.86 : 0.78;
  } else if (min < 0.75 && (worstKind === 'clash' || worstKind === 'triad' || worstKind === 'near')) harmony = worstKind;
  else if (groups.length === 0) harmony = 'neutral';
  else if (groups.length === 1) {
    const lead = groups[0].lead;
    const shades = tones.some((t) => t.neutral && !t.achromatic && PAIRS[lead.id][t.id][1] === 'tonal');
    harmony = neutrals && !shades ? 'pop' : 'tonal';
  }
  else {
    const k = PAIRS[groups[0].lead.id][groups[1].lead.id][1];
    if (k === 'clash' || k === 'triad') {
      // The two lead colours fight, even if no single pair of pieces looked bad.
      harmony = k;
      worstTones = [groups[0].lead, groups[1].lead];
    } else harmony = k === 'complement' || k === 'analogous' || k === 'earth' || k === 'pastel' || k === 'tonal' ? k : 'analogous';
  }

  // A vivid complement works better as a small accent than two equal
  // blocks. Leave more room for colour blocking in expressive wardrobes.
  if (harmony === 'complement' && groups[0].lead.C + groups[1].lead.C > 95) {
    const ratio = groups[1].area / groups[0].area;
    if (ratio >= 0.65) {
      harmony = 'triad';
      worstTones = [groups[0].lead, groups[1].lead];
      score -= (relaxed ? 0.04 : 0.1) * ratio;
    }
  }

  // A small piece repeating a colour from elsewhere ties the look together.
  let echo: [Item, Item] | undefined;
  if (harmony !== 'mono')
    for (let i = 0; i < n && !echo; i++) {
      if (slots[i] !== 'shoes' && slots[i] !== 'accessory' && slots[i] !== 'layer') continue;
      for (let j = 0; j < n; j++) {
        if (i === j || slots[j] === 'shoes' || slots[j] === 'accessory') continue;
        const direct = tones[i].id === tones[j].id && !tones[i].achromatic;
        const fromPattern = items[j].pattern !== 'plain' && seconds[j].some((t) => t.id === tones[i].id);
        if (direct || fromPattern) { echo = [items[i], items[j]]; break; }
      }
    }
  if (echo) score += 0.03;
  // A print whose second colour is picked up by another main piece.
  for (let i = 0; i < n; i++) {
    if (items[i].pattern !== 'plain' && seconds[i].some((t) =>
      items.some((o, j) => j !== i && o.colors[0] === t.id && slots[j] !== 'accessory'))) { score += 0.03; break; }
  }
  // No light-dark contrast at all reads flat (unless it is one colour on purpose).
  if (harmony !== 'mono') {
    let lo = 100, hi = 0;
    for (const t of tones) { if (t.L < lo) lo = t.L; if (t.L > hi) hi = t.L; }
    if (hi - lo < 12) score -= 0.05;
  }
  if (vibes.includes('Minimal') && (harmony === 'mono' || harmony === 'neutral' || harmony === 'tonal')) score += 0.03;
  // The verdict must agree with the colour story: a named clash is never a great match.
  if (harmony === 'clash') score = Math.min(score, relaxed ? 0.62 : 0.55);
  else if (harmony === 'triad') score = Math.min(score, relaxed ? 0.72 : 0.66);
  else if (harmony === 'near') score = Math.min(score, 0.68);
  else if (harmony === 'busy') score = Math.min(score, relaxed ? 0.76 : 0.64);
  return {
    score: Math.max(0, Math.min(1, score)), harmony, lead: groups[0]?.lead, second: groups[1]?.lead, echo,
    worst: min < 0.75 ? worst : undefined,
    worstTones: harmony === 'clash' || harmony === 'triad' || harmony === 'near' ? worstTones : undefined,
  };
}

type PatternDetail = { score: number; count: number; lead?: Item; clash?: boolean };

function patternPart(items: Item[], vibes: Vibe[]): PatternDetail {
  const printed = items.filter((i) => i.pattern !== 'plain' && slotOf(i) !== 'accessory' && slotOf(i) !== 'shoes');
  if (printed.length === 0) return { score: 0.92, count: 0 };
  if (printed.length === 1) return { score: 1, count: 1, lead: printed[0] };
  if (printed.length >= 3) return { score: 0.15, count: printed.length, clash: true };
  const [a, b] = printed;
  const relaxed = vibes.includes('Boho') || vibes.includes('Ethnic') ? 0.12 : 0;
  const shared = a.colors.some((c) => b.colors.includes(c));
  if (a.pattern === b.pattern) return { score: 0.4 + relaxed, count: 2, clash: true };
  const quiet = (QUIET_PATTERNS.has(a.pattern) ? 1 : 0) + (QUIET_PATTERNS.has(b.pattern) ? 1 : 0);
  if (quiet === 0) return { score: 0.3 + relaxed, count: 2, clash: true };
  const base = quiet === 2 ? 0.66 : 0.7;
  return { score: Math.min(1, base + (shared ? 0.1 : 0) + relaxed), count: 2 };
}

type FormalityDetail = { score: number; mean: number; range: number; clash?: [Item, Item]; classic?: [Item, Item] };

function formalityPart(items: Item[]): FormalityDetail {
  let lo = 5, hi = 1, sum = 0, count = 0, coreSum = 0;
  let layer: Item | undefined;
  for (const i of items) {
    const slot = slotOf(i);
    if (slot === 'accessory') continue;
    const f = formalityOf(i);
    sum += f;
    count++;
    if (slot === 'layer') { layer = i; continue; }
    coreSum += f;
    if (f < lo) lo = f;
    if (f > hi) hi = f;
  }
  const core = count - (layer ? 1 : 0);
  if (core < 2) return { score: 0.9, mean: count ? sum / count : 2.5, range: 0 };
  const range = hi - lo;
  // Mixing one step up or down is modern; opposite ends of the dress code is not.
  let score = range <= 1.5 ? 1 : range <= 2.5 ? 1 - (range - 1.5) * 0.18 : range <= 3.5 ? 0.82 - (range - 2.5) * 0.32 : 0.3;
  if (layer && Math.abs(formalityOf(layer) - coreSum / core) > 2.5) score *= 0.85;
  let clash: [Item, Item] | undefined;
  let classic: [Item, Item] | undefined;
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const key = pairKey(items[i].category, items[j].category);
      if (!clash && TYPE_CLASHES.has(key)) clash = [items[i], items[j]];
      if (!classic && TYPE_CLASSICS.has(key)) classic = [items[i], items[j]];
    }
  if (clash) score *= 0.5;
  else if (classic) score = Math.min(1, score + 0.05);
  return { score, mean: sum / count, range, clash, classic };
}

function stylePart(items: Item[]): number {
  let sum = 0, weight = 0;
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const w = slotOf(items[i]) === 'accessory' || slotOf(items[j]) === 'accessory' ? 0.4 : 1;
      sum += (STYLE_FIT[items[i].style]?.[items[j].style] ?? 0.5) * w;
      weight += w;
    }
  return weight ? sum / weight : 1;
}

/** Knitwear reads as cold-weather clothing even when worn as the top. */
const KNITS = new Set(['sweater', 'hoodie', 'cardigan']);

function seasonPart(items: Item[]): number {
  let lo = 5, hi = 1, summery = false, heavy = false, knit = false;
  for (const i of items) {
    const slot = slotOf(i);
    const cat = CATEGORY[i.category];
    if (cat?.minTemp != null && cat.minTemp >= 12) summery = true; // tank, shorts, sandals
    if (KNITS.has(i.category) && i.warmth >= 4) knit = true;
    if (slot === 'layer') { if (i.warmth >= 5) heavy = true; continue; }
    if (slot === 'accessory') { if (i.category === 'scarf') heavy = true; continue; }
    if (i.warmth < lo) lo = i.warmth;
    if (i.warmth > hi) hi = i.warmth;
  }
  if (summery && heavy) return 0.35;
  if (summery && knit) return 0.5;
  const range = hi - lo;
  return range <= 2 ? 1 : range === 3 ? 0.72 : 0.42;
}

// ---------- the score ----------

export type MatchParts = { colour: number; pattern: number; formality: number; style: number; season: number };

const WEIGHTS: MatchParts = { colour: 0.4, pattern: 0.14, formality: 0.18, style: 0.16, season: 0.12 };

function blend(p: MatchParts) {
  let raw = p.colour * WEIGHTS.colour + p.pattern * WEIGHTS.pattern + p.formality * WEIGHTS.formality + p.style * WEIGHTS.style + p.season * WEIGHTS.season;
  // One badly wrong part spoils the look more than an average suggests: the
  // weakest part caps the score, so a clash can never read as a great match.
  const weakest = Math.min(p.colour, p.pattern, p.formality, p.style, p.season);
  if (weakest < 0.5) raw *= 0.92;
  // A severe clash should not earn a "Good match" just because the other
  // dimensions are strong. This is continuous at the 0.7 boundary.
  raw = Math.min(raw, 0.6 + 0.4 * weakest, 0.32 + 0.8 * weakest);
  return Math.max(0, Math.min(1, raw));
}

/** The numbers only. Cheap enough to run on every candidate outfit. */
export function matchParts(items: Item[], vibes: Vibe[] = []): MatchParts & { raw: number } {
  const parts: MatchParts = {
    colour: colourPart(items, vibes).score,
    pattern: patternPart(items, vibes).score,
    formality: formalityPart(items).score,
    style: stylePart(items),
    season: seasonPart(items),
  };
  return { ...parts, raw: blend(parts) };
}

export type MatchReport = {
  /** 0–100. */
  score: number;
  verdict: string;
  /** Short name of the colour story, e.g. "Complementary". */
  harmony: string;
  /** One sentence on why it works (or what to watch). */
  headline: string;
  parts: MatchParts;
  /** Up to three short reasons it works. */
  highlights: string[];
  /** Up to two things working against it. */
  cautions: string[];
  /** One hex per piece, in the order given. */
  palette: string[];
};

export function verdictFor(score: number) {
  return score >= 92 ? 'Perfect match' : score >= 84 ? 'Great match' : score >= 72 ? 'Good match' : score >= 58 ? 'Bold mix' : 'Risky mix';
}

const HARMONY_LABEL: Record<Harmony, string> = {
  mono: 'Monochrome', neutral: 'Neutrals', pop: 'Pop of colour', tonal: 'Tonal', analogous: 'Neighbouring colours',
  complement: 'Complementary', earth: 'Earth tones', pastel: 'Pastels', near: 'Near miss', triad: 'Bold colours', clash: 'Colour clash', busy: 'Busy palette',
};

const lower = (s: string) => s.toLowerCase();
const short = (i: Item) => lower(CATEGORY[i.category]?.label ?? i.name);

/** Score a set of garments and explain the result. */
export function matchItems(items: Item[], vibes: Vibe[] = []): MatchReport {
  const colour = colourPart(items, vibes);
  const pattern = patternPart(items, vibes);
  const formality = formalityPart(items);
  const parts: MatchParts = { colour: colour.score, pattern: pattern.score, formality: formality.score, style: stylePart(items), season: seasonPart(items) };
  const score = Math.round(blend(parts) * 100);
  const highlights: string[] = [];
  const cautions: string[] = [];
  const a = colour.lead ? lower(colour.lead.label) : '';
  const b = colour.second ? lower(colour.second.label) : '';
  const first = tone(items[0]?.colors[0]);

  let headline: string;
  switch (colour.harmony) {
    case 'mono': headline = `${first.label} from top to toe. One colour, zero doubt.`; highlights.push(`All ${lower(first.label)}`); break;
    case 'neutral': headline = 'Quiet neutrals with enough contrast to look deliberate.'; highlights.push('Neutrals that layer cleanly'); break;
    case 'pop': headline = `One pop of ${a}, everything else stays quiet.`; highlights.push(`${colour.lead!.label} leads, neutrals follow`); break;
    case 'tonal': headline = `Shades of ${a}, light against dark.`; highlights.push(`Tonal ${a}`); break;
    case 'analogous': headline = `${colour.lead!.label} and ${b} sit side by side on the colour wheel.`; highlights.push(`${colour.lead!.label} + ${b}: neighbours`); break;
    case 'complement': headline = `${colour.lead!.label} and ${b} are opposites, and opposites click.`; highlights.push(`${colour.lead!.label} + ${b}: opposites`); break;
    case 'earth': headline = 'Earth tones that belong together.'; highlights.push('Earth tones'); break;
    case 'pastel': headline = `Soft ${a} and ${b} keep each other calm.`; highlights.push('Soft pastels'); break;
    case 'busy': headline = 'Three colours are competing here. Swap one for a neutral.'; cautions.push('Three colours competing'); break;
    default: {
      const [x, y] = colour.worst ?? [items[0], items[1]];
      const [tx, ty] = colour.worstTones ?? [tone(x?.colors[0]), tone(y?.colors[0])];
      const cx = lower(tx.label), cy = lower(ty.label);
      // Name the pieces only when it is their main colours that clash.
      const mains = colour.worst && tx.id === tone(x.colors[0]).id && ty.id === tone(y.colors[0]).id;
      headline = colour.harmony === 'near'
        ? `The ${cx} and ${cy} are close but not the same. Try more contrast.`
        : mains
          ? `The ${cx} ${short(x)} and ${cy} ${short(y)} pull against each other.`
          : `The ${cx} and ${cy} pull against each other. Try a neutral with one of them.`;
      cautions.push(colour.harmony === 'near' ? `${cap(cx)} and ${cy}: too close` : `${cap(cx)} and ${cy} compete`);
    }
  }
  if (colour.echo) highlights.push(`${cap(short(colour.echo[0]))} echo the ${short(colour.echo[1])}`);

  if (pattern.clash) cautions.push(pattern.count >= 3 ? 'Too many patterns' : 'Two patterns compete');
  else if (pattern.count === 1) highlights.push(`One ${pattern.lead!.pattern} piece, the rest plain`);
  else if (pattern.count === 2) highlights.push('Two patterns, tied by colour');
  else highlights.push('Clean solids');

  if (formality.clash) cautions.push(`${cap(short(formality.clash[0]))} with ${short(formality.clash[1])}: different dress codes`);
  else if (formality.classic) highlights.push(`${cap(short(formality.classic[0]))} + ${short(formality.classic[1])}: a classic`);
  else if (formality.range <= 1.5) highlights.push(formality.mean <= 2.1 ? 'Relaxed all the way down' : formality.mean <= 3.4 ? 'Smart-casual balance' : 'Sharp all the way down');
  else if (formality.range <= 2.5) highlights.push('Dressed-up meets relaxed');
  else cautions.push('Dress codes far apart');

  if (parts.style < 0.5) cautions.push('Styles from different worlds');
  if (parts.season < 0.6) cautions.push('Summer and winter pieces together');

  return {
    score,
    verdict: verdictFor(score),
    harmony: HARMONY_LABEL[colour.harmony],
    headline,
    parts,
    highlights: highlights.slice(0, 3),
    cautions: cautions.slice(0, 2),
    palette: items.map((i) => tone(i.colors[0]).hex),
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const SLOT_ORDER: Slot[] = ['layer', 'top', 'one_piece', 'bottom', 'shoes', 'accessory'];

/** The garments of an outfit, in a stable head-to-toe order. */
export function piecesOf(slots: OutfitSlots, byId: ReadonlyMap<string, Item>): Item[] {
  const out: Item[] = [];
  for (const s of SLOT_ORDER) {
    const item = slots[s] ? byId.get(slots[s]!) : undefined;
    if (item) out.push(item);
  }
  return out;
}

export function matchOutfit(slots: OutfitSlots, byId: ReadonlyMap<string, Item>, vibes: Vibe[] = []): MatchReport {
  return matchItems(piecesOf(slots, byId), vibes);
}

/** 0–100 for two pieces worn together. */
export function pairScore(a: Item, b: Item): number {
  return Math.round(matchParts([a, b]).raw * 100);
}

/** The pieces from other slots that go best with this one. */
export function bestPartners(item: Item, items: Item[], limit = 6): { item: Item; score: number }[] {
  const slot = slotOf(item);
  const date = today();
  const excluded = (s: Slot) => s === slot || (slot === 'one_piece' && (s === 'top' || s === 'bottom')) || (s === 'one_piece' && (slot === 'top' || slot === 'bottom'));
  return items
    .filter((o) => o.id !== item.id && available(o, date) && !excluded(slotOf(o)) && !item.neverPairWith.includes(o.id) && !o.neverPairWith.includes(item.id))
    .map((o) => ({ item: o, score: pairScore(item, o) }))
    .sort((x, y) => y.score - x.score)
    .slice(0, limit);
}

export type Swap = { slot: Slot; id: string; score: number; gain: number };

/**
 * The single swap that lifts the match the most, from the alternatives the
 * engine already ranked for each slot. Null when nothing beats the current look.
 */
export function bestSwap(
  slots: OutfitSlots,
  alternatives: Partial<Record<Slot, string[]>>,
  byId: ReadonlyMap<string, Item>,
  vibes: Vibe[] = [],
  locked: OutfitSlots = {},
  date = today(),
): Swap | null {
  const current = Math.round(matchParts(piecesOf(slots, byId), vibes).raw * 100);
  let best: Swap | null = null;
  for (const slot of Object.keys(alternatives) as Slot[]) {
    if (locked[slot] || !slots[slot]) continue;
    for (const id of alternatives[slot] ?? []) {
      if (id === slots[slot] || !byId.has(id)) continue;
      const next = { ...slots, [slot]: id };
      if (!validSlots(next, byId, date)) continue;
      const pieces = piecesOf(next, byId);
      const score = Math.round(matchParts(pieces, vibes).raw * 100);
      if (score > current + 1 && (!best || score > best.score)) best = { slot, id, score, gain: score - current };
    }
  }
  return best;
}
