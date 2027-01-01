import { validSlots } from './outfit-actions';
// Search compatible outfits on-device. The posterior personalizes the ranking,
// with bounded Thompson exploration among close, wearable alternatives.
import { bandFor, type Band } from '../design/tokens';
import {
  CATEGORY, COLOR, OCCASION_DAYS, OCCASION_STYLE_FIT, VIBE_STYLES,
  type Occasion, type Slot, type Vibe,
} from './catalog';
import { daysBetween, uid, weekday } from './dates';
import type { DayWeather, FeatureVec, Item, Outfit, OutfitSlots, Profile, Taste } from './types';
import { windWord } from './weather';
import { streakWithFreezes } from './habit';
import { formalityOf, matchItems, matchParts, piecesOf, type MatchReport } from './match';

export const FEATURES = [
  'temp_fit', 'occasion_fit', 'color_harmony', 'pattern_balance', 'style_coherence',
  'vibe_match', 'freshness', 'ghost_bonus', 'repeat_penalty', 'similarity_to_recent',
] as const;

/** v1 hand-tuned weights (§10.4), used as the prior mean of the per-user model. */
export const V1_WEIGHTS = [3.0, 1.5, 2.2, 1.2, 1.6, 0.8, 1.0, 0.5, -3.0, -1.0];

/** Outfits scoring below this (0–1) are only offered when the closet has nothing better. */
export const MATCH_FLOOR = 0.72;

export function initialTaste(): Taste {
  const d = V1_WEIGHTS.length;
  return {
    mean: [...V1_WEIGHTS],
    cov: Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => (i === j ? 0.35 : 0))),
    n: 0,
  };
}

// ---------- helpers ----------

export function slotOf(item: Item): Slot {
  return CATEGORY[item.category]?.slot ?? 'top';
}

export function itemClo(item: Item): number {
  const c = CATEGORY[item.category];
  if (!c) return 0.1;
  return c.clo * (1 + 0.15 * (item.warmth - c.warmth));
}

/** Smooth target insulation curve (§10.2), with a 0.1 clo baseline for socks/underwear. */
export function cloCurve(t: number) {
  return 0.3 + 1.4 / (1 + Math.exp((t - 13) / 5));
}

const BASE_CLO = 0.1;

export function occasionFor(date: string, profile: Profile): Occasion | null {
  const wd = weekday(date);
  for (const o of profile.occasions) if (OCCASION_DAYS[o].includes(wd)) return o;
  return null;
}

function isGhost(item: Item, date: string) {
  const ref = item.lastWorn ?? item.createdAt.slice(0, 10);
  return daysBetween(ref, date) >= 60 && (item.wearCount > 0 || daysBetween(item.createdAt.slice(0, 10), date) >= 60);
}

function daysSinceWorn(item: Item, date: string) {
  if (!item.lastWorn) return 21;
  return Math.max(0, daysBetween(item.lastWorn, date));
}

/** 0–1 colour harmony of a set of pieces (see match.ts for the rules). */
export function colorHarmony(items: Item[], vibes: Vibe[]): number {
  return matchParts(items, vibes).colour;
}

// Style tags alone cannot distinguish a minimal tank from a minimal shirt.
function occasionFit(item: Item, occasion: Occasion | null) {
  if (!occasion) return 0.7;
  const style = OCCASION_STYLE_FIT[occasion][item.style] ?? 0.5;
  if (slotOf(item) === 'accessory') return style;
  if (occasion === 'office' || occasion === 'formal') {
    const target = occasion === 'office' ? 3 : 4;
    return style * Math.max(0.2, 1 - 0.4 * Math.max(0, target - formalityOf(item)));
  }
  if (occasion === 'gym' && !['tank', 'tshirt', 'hoodie', 'shorts', 'joggers', 'sneakers', 'jacket'].includes(item.category))
    return style * 0.25;
  return style;
}

// ---------- context ----------

export type SpinContext = {
  date: string;
  weather: DayWeather;
  profile: Profile;
  items: Item[];
  history: Outfit[]; // past outfits (any state)
  locks?: OutfitSlots;
  /** Extra warmth bias from "Not today → too cold/warm" (°C). */
  bias?: number;
  /** Item ids to avoid this spin (e.g. rejected as dirty). */
  avoid?: string[];
  taste: Taste;
  /** Use the posterior mean instead of a Thompson draw (for alternatives / tests). */
  greedy?: boolean;
};

export type SpinResult =
  | { ok: true; outfit: Outfit }
  | { ok: false; missing: Slot[] };

type Ctx = SpinContext & {
  tPref: number;
  tPrefMin: number;
  target: number;
  targetMin: number;
  occasion: Occasion | null;
  stats: Map<Item, { occasion: number; vibe: number; fresh: number; ghost: boolean }>;
  recent: Set<string>[];
  wornCombos: Set<string>;
  needsLayer: boolean;
};

function buildCtx(c: SpinContext): Ctx {
  const mu = c.profile.thermalMu + (c.bias ?? 0);
  const tPref = c.weather.feels - mu;
  const tPrefMin = c.weather.feelsMin - mu;
  const recentOutfits = c.history
    .filter((o) => o.state === 'worn' && o.date < c.date && daysBetween(o.date, c.date) <= 7);
  const wornCombos = new Set(
    c.history
      .filter((o) => o.state === 'worn' && daysBetween(o.date, c.date) <= 14 && o.date < c.date)
      .map((o) => comboHash(o.slots)),
  );
  // Cache the date arithmetic and profile lookups once per item, not per outfit.
  const occasion = occasionFor(c.date, c.profile);
  const wanted = new Set(c.profile.vibes.flatMap((v) => VIBE_STYLES[v]));
  const stats = new Map(c.items.map((i) => [i, {
    occasion: occasionFit(i, occasion),
    vibe: wanted.size ? Number(wanted.has(i.style)) : 0.6,
    fresh: Math.min(daysSinceWorn(i, c.date), 21) / 21,
    ghost: isGhost(i, c.date),
  }]));
  const swing = c.weather.feelsMax - c.weather.feelsMin;
  return {
    ...c,
    tPref,
    tPrefMin,
    target: cloCurve(tPref),
    targetMin: cloCurve(tPrefMin),
    occasion, stats,
    recent: recentOutfits.map((o) => new Set(Object.values(o.slots).filter(Boolean) as string[])),
    wornCombos,
    needsLayer: swing >= 7 || tPrefMin < 12,
  };
}

export function comboHash(s: OutfitSlots) {
  return Object.values(s).filter(Boolean).sort().join('|');
}

// ---------- stage 1: per-item filters and scores ----------

function eligible(item: Item, ctx: Ctx, strict: boolean): boolean {
  if (item.archived) return false;
  if (item.laundryUntil && item.laundryUntil > ctx.date) return false;
  if (ctx.avoid?.includes(item.id)) return false;
  const cat = CATEGORY[item.category];
  if (!cat) return false;
  const slot = cat.slot;
  if (strict && item.lastWorn && item.lastWorn < ctx.date) {
    const d = daysBetween(item.lastWorn, ctx.date);
    if ((slot === 'top' || slot === 'one_piece') && d < 3) return false;
    if (slot === 'bottom' && d < 2) return false;
  }
  const t = ctx.tPref;
  if (cat.minTemp != null && ctx.tPrefMin < cat.minTemp) return false;
  if (cat.maxTemp != null && t > cat.maxTemp && slot !== 'top') return false;
  if (slot === 'top' && cat.layer === 'mid' && t > (cat.maxTemp ?? 99)) return false;
  if (slot === 'shoes') {
    if (ctx.weather.rain >= 50 && !item.rainOk) return false;
    if (ctx.weather.condition === 'snow' && !cat.closedShoe) return false;
  }
  if (strict && ctx.occasion === 'formal' && (item.style === 'sporty' || item.style === 'street')) return false;
  if (strict && ctx.occasion === 'gym' && slot !== 'accessory' && slot !== 'layer') {
    if (item.style !== 'sporty' && item.style !== 'street') return false;
  }
  return true;
}

// ---------- features for a whole outfit ----------

function evaluate(slots: OutfitSlots, byId: Map<string, Item>, ctx: Ctx): { x: FeatureVec; match: number } {
  const items = Object.values(slots).map((id) => byId.get(id!)!).filter(Boolean);
  const clo = BASE_CLO + items.reduce((s, i) => s + itemClo(i), 0);
  // Without the layer for the warm part of the day; with it for the coldest part.
  const layer = slots.layer ? byId.get(slots.layer) : undefined;
  const cloNoLayer = clo - (layer ? itemClo(layer) : 0);
  let tempFit: number;
  if (layer && ctx.needsLayer) {
    const warm = 1 - Math.abs(cloNoLayer - ctx.target) / ctx.target;
    const cold = 1 - Math.abs(clo - ctx.targetMin) / ctx.targetMin;
    tempFit = Math.max(0, 0.5 * warm + 0.5 * cold);
  } else {
    tempFit = Math.max(0, 1 - Math.abs(clo - ctx.target) / ctx.target);
    if (ctx.needsLayer && !layer && ctx.targetMin - clo > 0.25) tempFit *= 0.6;
  }
  // Total insulation hardly distinguishes boots from sneakers. Account for
  // heavy footwear on hot, dry days without excluding rain-safe choices.
  const shoes = slots.shoes && byId.get(slots.shoes);
  if (shoes && shoes.warmth >= 3 && ctx.tPref > 24 && ctx.weather.rain < 50) {
    tempFit *= 1 - Math.min(0.4, (ctx.tPref - 24) * 0.06);
  }
  let occ = 0, vibe = 0, fresh = 0, ghost = 0;
  for (const item of items) {
    const stats = ctx.stats.get(item)!;
    occ += stats.occasion;
    vibe += stats.vibe;
    fresh += stats.fresh;
    if (stats.ghost) ghost = 1;
  }
  const repeat = ctx.wornCombos.size && ctx.wornCombos.has(comboHash(slots)) ? 1 : 0;
  let sim = 0;
  for (const r of ctx.recent) {
    let shared = 0;
    for (const i of items) if (r.has(i.id)) shared++;
    sim = Math.max(sim, shared / Math.max(items.length, r.size));
  }
  const m = matchParts(items, ctx.profile.vibes);
  return {
    x: [
      tempFit,
      occ / items.length,
      m.colour,
      m.pattern,
      // "Does it hang together": style family, dress code and season in one number.
      0.4 * m.style + 0.35 * m.formality + 0.25 * m.season,
      vibe / items.length,
      fresh / items.length,
      ghost,
      repeat,
      sim,
    ],
    match: m.raw,
  };
}

function features(slots: OutfitSlots, byId: Map<string, Item>, ctx: Ctx): FeatureVec {
  return evaluate(slots, byId, ctx).x;
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);

// ---------- Thompson sampling ----------

function cholesky(m: number[][]): number[][] {
  const n = m.length;
  const L = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = m[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-9)) : s / L[j][j];
    }
  return L;
}

function gauss() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function sampleWeights(t: Taste): number[] {
  const L = cholesky(t.cov);
  const z = t.mean.map(() => gauss());
  return t.mean.map((m, i) => m + L[i].reduce((s, l, k) => s + l * z[k], 0));
}

/** Closed-form Bayesian linear update (Kalman in weight space). */
export function updateTaste(t: Taste, x: number[], target: number, noise = 1.0): Taste {
  const S = t.cov;
  const Sx = S.map((row) => dot(row, x));
  const denom = dot(x, Sx) + noise;
  const K = Sx.map((v) => v / denom);
  const err = target - dot(t.mean, x);
  const mean = t.mean.map((m, i) => m + K[i] * err);
  const cov = S.map((row, i) => row.map((v, j) => v - K[i] * Sx[j]));
  return { mean, cov, n: t.n + 1 };
}

/** Feedback → taste update (§10.8). */
export function learnFromOutfit(t: Taste, x: FeatureVec, kind: 'worn' | 'mood' | 'swap_kept'): Taste {
  const base = dot(t.mean, x);
  if (kind === 'worn') return updateTaste(t, x, base + 1, 2);
  if (kind === 'swap_kept') return updateTaste(t, x, base + 0.5, 3);
  return updateTaste(t, x, base - 1.5, 1.5);
}

/** Personal thermal model (§10.6). */
export function updateThermal(
  mu: number,
  variance: number,
  kind: 'too_cold' | 'too_warm' | 'comfortable',
): { mu: number; variance: number } {
  const [delta, r] = kind === 'too_cold' ? [2, 1.5 ** 2] : kind === 'too_warm' ? [-2, 1.5 ** 2] : [0, 16];
  const obs = mu + delta;
  const K = variance / (variance + r);
  return { mu: mu + K * (obs - mu), variance: (1 - K) * variance };
}

// ---------- the spin ----------

type Candidate = { slots: OutfitSlots; x: FeatureVec; match: number; rank: number };

// Keep the persisted ten-feature taste model. Give the full compatibility score
// (including its weakest-part cap) a separate vote, even for a brand new user.
function rankLook(c: Pick<Candidate, 'x' | 'match'>, weights: number[]) {
  // Rotation is a tie-breaker. A single neglected accessory should not
  // win over comfort or occasion fit for the rest of the outfit.
  return dot(weights, c.x) + 4 * c.match - 0.35 * c.x[7];
}

function sameCore(a: OutfitSlots, b: OutfitSlots) {
  return a.top === b.top && a.bottom === b.bottom && a.one_piece === b.one_piece && a.shoes === b.shoes;
}

// Exhaustive for small wardrobes. For larger ones, keep a diverse beam before
// expanding the next slot, so duplicates cannot crowd out other colour stories.
const EXPANSION_BUDGET = 800;

// In large closets, search once per interchangeable garment. Items with
// constraints or recent history are distinct even when their tags coincide.
// Keep the full lists for manual swaps.
function representatives(ctx: Ctx) {
  const distinct = new Set(Object.values(ctx.locks ?? {}));
  for (const item of ctx.items) {
    if (item.neverPairWith.length) distinct.add(item.id);
    for (const id of item.neverPairWith) distinct.add(id);
  }
  for (const o of ctx.history) {
    if (o.date <= ctx.date && daysBetween(o.date, ctx.date) <= 14)
      for (const id of Object.values(o.slots)) distinct.add(id);
  }
  return (list: Item[]) => {
    const seen = new Set<string>();
    return list.filter((i) => {
      if (distinct.has(i.id)) return true;
      const stats = ctx.stats.get(i)!;
      const key = [i.category, i.colors.join(','), i.pattern, i.style, i.warmth, stats.fresh, stats.ghost].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
}

function shortlist(candidates: Candidate[], branches: number, byId: Map<string, Item>) {
  if (candidates.length * branches <= EXPANSION_BUDGET) return candidates;
  const width = Math.max(12, Math.floor(EXPANSION_BUDGET / branches));
  const seen = new Set<string>();
  const beam: Candidate[] = [], backups: Candidate[] = [];
  for (const c of candidates.sort((a, b) => b.rank - a.rank)) {
    const key = Object.values(c.slots).map((id) => {
      const i = byId.get(id!)!;
      return i.category + ':' + i.colors[0] + ':' + i.pattern;
    }).join('|');
    if (!seen.has(key)) {
      seen.add(key);
      beam.push(c);
      if (beam.length === width) break;
    } else if (backups.length < width) backups.push(c);
  }
  return beam.concat(backups.slice(0, width - beam.length));
}

// Learn role-specific colour preferences from outfits actually worn. Shrink
// sparse evidence towards zero and cap its influence to break close ties only.
function palettePreference(ctx: Ctx, byId: Map<string, Item>) {
  const counts = new Map<string, number>();
  const pair = (s: OutfitSlots) => {
    const top = byId.get((s.top ?? s.one_piece)!)?.colors[0];
    const partner = byId.get((s.one_piece ? s.shoes : s.bottom)!)?.colors[0];
    return top && partner ? [s.one_piece ? 'dress' : 'separates', top, partner].join('|') : '';
  };
  for (const o of ctx.history) {
    if (o.state !== 'worn' || o.date >= ctx.date || daysBetween(o.date, ctx.date) > 180) continue;
    const key = pair(o.slots);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (slots: OutfitSlots) => {
    const count = counts.size ? counts.get(pair(slots)) ?? 0 : 0;
    return 0.35 * count / (count + 3);
  };
}

export function spin(input: SpinContext): SpinResult {
  const ctx = buildCtx(input);
  const byId = new Map(input.items.map((i) => [i.id, i]));
  const pool = (slot: Slot, pred?: (i: Item) => boolean) => {
    const all = input.items.filter((i) => slotOf(i) === slot && (!pred || pred(i)));
    let ok = all.filter((i) => eligible(i, ctx, true));
    if (!ok.length) ok = all.filter((i) => eligible(i, ctx, false));
    // A missing optional layer is preferable to a winter coat in the heat.
    if (!ok.length && !pred && slot !== 'layer' && slot !== 'accessory') {
      ok = all.filter((i) => !i.archived && CATEGORY[i.category] && !(i.laundryUntil && i.laundryUntil > ctx.date)
        && !ctx.avoid?.includes(i.id) && !(slot === 'shoes' && ((ctx.weather.rain >= 50 && !i.rainOk)
          || (ctx.weather.condition === 'snow' && !CATEGORY[i.category].closedShoe))));
    }
    return ok.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  };

  const tops = pool('top');
  const bottoms = pool('bottom');
  const pieces = pool('one_piece');
  const shoes = pool('shoes');
  const layers = [
    ...pool('layer'),
    // Sweaters / hoodies can be worn as a mid layer over a base top.
    ...pool('top', (i) => !!CATEGORY[i.category]?.canLayer),
  ];
  const accessories = pool('accessory');

  const missing: Slot[] = [];
  if (!tops.length && !pieces.length) missing.push('top');
  if (!bottoms.length && !pieces.length) missing.push('bottom');
  if (!shoes.length) missing.push('shoes');
  if (missing.length) return { ok: false, missing };

  const L = input.locks ?? {};
  for (const [slot, id] of Object.entries(L)) {
    const item = byId.get(id!);
    if (!item || !eligible(item, ctx, false) || !validSlots({ [slot]: id }, byId, ctx.date)) return { ok: false, missing: [slot as Slot] };
  }
  if (L.one_piece && (L.top || L.bottom)) return { ok: false, missing: ['one_piece'] };
  const preference = palettePreference(ctx, byId);
  const assess = (slots: OutfitSlots): Candidate => {
    const result = evaluate(slots, byId, ctx);
    return { slots, ...result, rank: rankLook(result, input.taste.mean) + preference(slots) };
  };

  // Include every locked piece from the start. Evaluate top/bottom pairs
  // together before pruning, including pieces far down the freshness list.
  const search = input.items.length > 60 ? representatives(ctx) : (list: Item[]) => list;
  const footwear = search(shoes);
  const shoeIds = new Set(footwear.map((i) => i.id));
  const blockedShoes = !L.shoes && input.items.some((i) =>
    i.neverPairWith.length && (shoeIds.has(i.id) || i.neverPairWith.some((id) => shoeIds.has(id))));
  let cands: Candidate[] = [];
  const addBase = (slots: OutfitSlots) => {
    if (!validSlots(slots, byId, ctx.date)) return;
    // Do not prune the only base that can legally take a shoe.
    if (blockedShoes && !footwear.some((i) => validSlots({ ...slots, shoes: i.id }, byId, ctx.date))) return;
    cands.push(assess(slots));
  };
  if (!L.one_piece) {
    const bases = L.top ? [byId.get(L.top)!] : search(tops);
    const pants = L.bottom ? [byId.get(L.bottom)!] : search(bottoms);
    for (const t of bases)
      for (const b of pants)
        addBase({ ...L, top: t.id, bottom: b.id });
  }
  if (!L.top && !L.bottom)
    for (const p of L.one_piece ? [byId.get(L.one_piece)!] : search(pieces))
      addBase({ ...L, one_piece: p.id });

  const expand = (slot: Slot, options: Item[], optional: boolean) => {
    if (L[slot] || !options.length) return;
    const beam = shortlist(cands, options.length + Number(optional), byId);
    const next = optional ? [...beam] : [];
    for (const c of beam) {
      for (const i of options) {
        const slots = { ...c.slots, [slot]: i.id };
        if (validSlots(slots, byId, ctx.date)) next.push(assess(slots));
      }
    }
    cands = next;
  };
  expand('shoes', footwear, false);
  expand('layer', search(layers), true);
  expand('accessory', search(accessories.filter((a) => accessoryFits(a, ctx))), true);
  if (!cands.length) return { ok: false, missing: ['top'] };

  // Compare compatibility within a practical comfort range. A perfect colour
  // match alone must not displace a warm layer in freezing weather.
  let bestTemp = 0;
  for (const c of cands) bestTemp = Math.max(bestTemp, c.x[0]);
  const wearable = cands.filter((c) => c.x[0] >= bestTemp - 0.16);
  const dressCode = ctx.occasion === 'office' || ctx.occasion === 'formal' || ctx.occasion === 'gym';
  let bestOccasion = 0;
  if (dressCode) for (const c of wearable) bestOccasion = Math.max(bestOccasion, c.x[1]);
  const comfortable = wearable.filter((c) => c.x[1] >= bestOccasion - 0.22);
  let bestMatch = 0;
  for (const c of comfortable) bestMatch = Math.max(bestMatch, c.match);
  const floor = Math.max(bestMatch - 0.1, Math.min(MATCH_FLOOR, bestMatch - 0.04));
  const matched = comfortable.filter((c) => c.match >= floor).sort((a, b) => b.rank - a.rank);
  const close = matched.filter((c) => c.rank >= matched[0].rank - 0.85);
  const previous = input.history.find((o) => o.date === ctx.date && o.state !== 'worn');
  const different = previous ? close.filter((c) => !sameCore(c.slots, previous.slots)) : [];
  const eligibleSet = (different.length ? different : close).slice(0, 30);
  const exploration = input.greedy ? null : sampleWeights(input.taste).map((w, i) => (w - input.taste.mean[i]) * 0.5);
  let best = eligibleSet[0];
  let bestScore = -Infinity;
  for (const c of eligibleSet) {
    const score = c.rank + (exploration ? dot(exploration, c.x) : 0);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  // Per-reel alternatives: rank other items for each slot with the rest fixed.
  const alternatives: Partial<Record<Slot, string[]>> = {};
  const altFor = (slot: Slot, list: Item[]) => {
    const scored = list
      .filter((i) => i.id !== best.slots[slot])
      .map((i) => {
        const s = { ...best.slots, [slot]: i.id };
        if (!validSlots(s, byId, ctx.date)) return null;
        const alt = assess(s);
        return { id: i.id, s: alt.rank };
      })
      .filter(Boolean) as { id: string; s: number }[];
    alternatives[slot] = [best.slots[slot]!, ...scored.sort((a, b) => b.s - a.s).slice(0, 7).map((x) => x.id)];
  };
  if (best.slots.top) altFor('top', tops);
  if (best.slots.bottom) altFor('bottom', bottoms);
  if (best.slots.one_piece) altFor('one_piece', pieces);
  altFor('shoes', shoes);
  if (best.slots.layer) altFor('layer', layers);

  const band: Band = bandFor(input.weather.feels, input.weather.rain);
  const match = matchItems(piecesOf(best.slots, byId), ctx.profile.vibes);
  const { reason, notes } = explain(best.slots, best.x, byId, ctx, match);
  return {
    ok: true,
    outfit: {
      id: uid(),
      date: input.date,
      slots: best.slots,
      locks: { ...L },
      reason,
      notes,
      band,
      weather: input.weather,
      state: 'proposed',
      features: best.x,
      match,
      alternatives,
      createdAt: new Date().toISOString(),
    },
  };
}

function accessoryFits(a: Item, ctx: Ctx) {
  const cat = a.category;
  if (cat === 'sunglasses') return ctx.weather.uv >= 5 && ctx.weather.condition === 'clear';
  if (cat === 'cap') return ctx.weather.uv >= 6 || ctx.profile.vibes.includes('Street');
  if (cat === 'scarf') return ctx.tPrefMin < 10;
  return true;
}

/** Rescore an outfit after the user swipes a reel (keeps features honest for learning). */
export function rescore(input: SpinContext, slots: OutfitSlots) {
  const ctx = buildCtx(input);
  const byId = new Map(input.items.map((i) => [i.id, i]));
  const x = features(slots, byId, ctx);
  const match = matchItems(piecesOf(slots, byId), ctx.profile.vibes);
  return { x, match, ...explain(slots, x, byId, ctx, match) };
}

// ---------- reason line + flat-lay notes (template based, no LLM, §10.9) ----------

const pickOne = <T,>(arr: T[], seed: number) => arr[Math.abs(Math.floor(seed)) % arr.length];

function explain(slots: OutfitSlots, x: FeatureVec, byId: Map<string, Item>, ctx: Ctx, match?: MatchReport) {
  const get = (s: Slot) => (slots[s] ? byId.get(slots[s]!) : undefined);
  const name = (i?: Item) => (i ? i.name.toLowerCase() : '');
  const w = ctx.weather;
  const seed = new Date(ctx.date).getDate() + Object.keys(slots).length;
  const layer = get('layer');
  const shoes = get('shoes');
  const top = get('top') ?? get('one_piece');
  const ghost = Object.values(slots).map((id) => byId.get(id!)!).find((i) => i && isGhost(i, ctx.date));
  const accentItem = Object.values(slots)
    .map((id) => byId.get(id!)!)
    .find((i) => i && COLOR[i.colors[0]] && !COLOR[i.colors[0]].neutral);
  const options: { score: number; text: string }[] = [];

  if (layer && w.coldFromHour != null)
    options.push({ score: 5, text: pickOne([
      `Warm now, ${w.feelsMin}° later. ${cap(name(layer))} for the evening.`,
      `It drops to ${w.feelsMin}° after ${hour(w.coldFromHour)}, so bring the ${name(layer)}.`,
    ], seed) });
  if (w.rain >= 50 && shoes)
    options.push({ score: 4.5, text: pickOne([
      `${w.rain}% chance of rain, so the closed ${name(shoes)} today.`,
      `Rain likely${w.rainFromHour != null ? ` from ${hour(w.rainFromHour)}` : ''}. ${cap(name(shoes))} can take it.`,
    ], seed) });
  if (ctx.profile.thermalMu >= 1.5 && layer)
    options.push({ score: 3.8, text: `You run cold, so we added the ${name(layer)}.` });
  if (ctx.occasion === 'formal' || ctx.occasion === 'office')
    options.push({ score: 2.5 + x[1], text: pickOne([
      `${ctx.occasion === 'office' ? 'Office day' : 'Something formal today'}, so we kept it sharp.`,
      `${ctx.occasion === 'office' ? 'Office' : 'Formal'} today. Clean lines, no fuss.`,
    ], seed) });
  if (ghost)
    options.push({
      score: 2.7,
      text: ghost.lastWorn
        ? `Haven't seen your ${name(ghost)} in ${daysBetween(ghost.lastWorn, ctx.date)} days. Today's its day.`
        : `Your ${name(ghost)} hasn't had a turn yet. Today's its day.`,
    });
  if (w.uv >= 6)
    options.push({ score: 3, text: pickOne([`Strong sun after noon (UV ${w.uv}). Keep it light.`, `UV ${w.uv} today. Breathable layers win.`], seed) });
  // When nothing about the weather needs saying, say why the pieces go together.
  if (match && match.score >= 80) options.push({ score: 2.2 + (match.score - 70) / 25, text: match.headline });
  const warm = layer ?? top;
  options.push({ score: 2 + x[0], text: pickOne([
    `${w.feels}° and ${windWord(w.wind)}, so the ${name(warm)} keeps you ${w.feels < 18 ? 'cosy' : 'comfortable'}.`,
    `Feels like ${w.feels}°. ${cap(name(top))} hits the sweet spot.`,
  ], seed) });

  options.sort((a, b) => b.score - a.score);
  const reason = options[0].text;

  const notes: { slot: Slot; text: string }[] = [];
  if (layer) notes.push({ slot: 'layer', text: w.coldFromHour != null ? `for after ${hour(w.coldFromHour)}` : w.wind >= 20 ? 'for the wind' : 'for the chill' });
  if (shoes && w.rain >= 50) notes.push({ slot: 'shoes', text: 'rain-safe' });
  else if (shoes && ctx.occasion === 'office') notes.push({ slot: 'shoes', text: 'desk to dinner' });
  if (ghost) notes.push({ slot: slotOf(ghost), text: 'long time no see!' });
  else if (accentItem) notes.push({ slot: slotOf(accentItem), text: 'the pop' });
  if (get('accessory')?.category === 'sunglasses') notes.push({ slot: 'accessory', text: 'for the sun' });
  if (get('accessory')?.category === 'scarf') notes.push({ slot: 'accessory', text: 'cold ears? no.' });
  if (!notes.length && top) notes.push({ slot: slotOf(top), text: w.feels > 24 ? 'breathable' : 'easy layer' });
  return { reason, notes: notes.slice(0, 3) };
}

function hour(h: number) {
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${h < 12 ? 'am' : 'pm'}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- streaks, coverage, insights ----------

export function streakOf(history: Outfit[], date: string, frozen: string[] = []): number {
  return streakWithFreezes(history, date, frozen);
}

export function coverage(items: Item[], history: Outfit[], date: string, days = 30) {
  const active = items.filter((i) => !i.archived);
  if (!active.length) return 0;
  const worn = new Set<string>();
  history
    .filter((o) => o.state === 'worn' && daysBetween(o.date, date) < days && o.date <= date)
    .forEach((o) => Object.values(o.slots).forEach((id) => id && worn.add(id)));
  return Math.round((active.filter((i) => worn.has(i.id)).length / active.length) * 100);
}

export function ghosts(items: Item[], date: string) {
  return items.filter((i) => !i.archived && isGhost(i, date));
}
