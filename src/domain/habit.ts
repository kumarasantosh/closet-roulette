// The habit loop (spec §7): forgiving streaks, earned freezes, a travel/illness
// pause, and doodle-pin badges. No guilt mechanics.
import { CATEGORY, COLOR } from './catalog';
import { addDays, daysBetween, weekday } from './dates';
import type { Item, Outfit, Profile } from './types';

/** Consecutive worn days ending today (or yesterday). Frozen days bridge gaps but don't add. */
export function streakWithFreezes(history: Outfit[], date: string, frozen: string[] = []): number {
  const worn = new Set(history.filter((o) => o.state === 'worn').map((o) => o.date));
  const ice = new Set(frozen);
  let n = 0;
  let d = worn.has(date) || ice.has(date) ? date : addDays(date, -1);
  for (let guard = 0; guard < 3650; guard++) {
    if (worn.has(d)) n++;
    else if (!ice.has(d)) break;
    d = addDays(d, -1);
  }
  return n;
}

/**
 * Run once per app open. Returns a profile patch:
 *  - a missed yesterday is covered by a freeze when one is available (or the streak is paused)
 *  - one freeze is earned per completed 7-day run (max 2 banked)
 */
export function reconcileStreak(profile: Profile, history: Outfit[], today: string): Partial<Profile> | null {
  const frozen = [...(profile.frozenDays ?? [])];
  let freezes = profile.streakFreezes ?? 0;
  const worn = new Set(history.filter((o) => o.state === 'worn').map((o) => o.date));
  const y = addDays(today, -1);
  let changed = false;
  if (!worn.has(y) && !frozen.includes(y)) {
    const before = streakWithFreezes(history, addDays(y, -1), frozen);
    if (profile.streakPaused) {
      frozen.push(y);
      changed = true;
    } else if (before > 0 && freezes > 0) {
      frozen.push(y);
      freezes -= 1;
      changed = true;
    }
  }
  const earnedKey = `freeze-${streakWithFreezes(history, today, frozen)}`;
  const s = streakWithFreezes(history, today, frozen);
  if (s > 0 && s % 7 === 0 && !frozen.includes(earnedKey) && worn.has(today)) {
    freezes = Math.min(2, freezes + 1);
    frozen.push(earnedKey); // marker so the same 7 isn't paid twice
    changed = true;
  }
  return changed ? { frozenDays: frozen.slice(-120), streakFreezes: freezes } : null;
}

export type Badge = { code: string; label: string; hint: string; glyph: 'umbrella' | 'layers' | 'moon' | 'palette' | 'dice' | 'ghost' | 'flame' };

export const BADGES: Badge[] = [
  { code: 'streak_7', label: 'Seven Up', hint: 'A 7-day streak', glyph: 'flame' },
  { code: 'streak_30', label: 'Month Strong', hint: 'A 30-day streak', glyph: 'flame' },
  { code: 'rain_ready', label: 'Rain Ready', hint: 'Wore a rain-safe outfit on a wet day', glyph: 'umbrella' },
  { code: 'layer_master', label: 'Layer Master', hint: 'Wore 10 layered outfits', glyph: 'layers' },
  { code: 'all_black', label: 'All-Black Week', hint: '5 black outfits in 7 days', glyph: 'moon' },
  { code: 'colour_brave', label: 'Colour Brave', hint: '5 outfits with a bold colour', glyph: 'palette' },
  { code: 'ghost_revival', label: 'Ghost Revival', hint: 'Wore something unworn for 60+ days', glyph: 'ghost' },
  { code: 'spins_100', label: '100 Spins', hint: 'Spun 100 times', glyph: 'dice' },
];

/** All badges currently earned, given the worn history. */
export function earnedBadges(history: Outfit[], items: Item[], spins: number, today: string, frozen: string[] = []): string[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const worn = history.filter((o) => o.state === 'worn');
  const out: string[] = [];
  const longest = longestStreak(worn.map((o) => o.date), frozen);
  if (longest >= 7) out.push('streak_7');
  if (longest >= 30) out.push('streak_30');
  const pieces = (o: Outfit) => Object.values(o.slots).map((id) => byId.get(id!)).filter(Boolean) as Item[];
  if (worn.some((o) => (o.weather?.rain ?? 0) >= 50 && pieces(o).some((i) => CATEGORY[i.category]?.slot === 'shoes' && i.rainOk))) out.push('rain_ready');
  if (worn.filter((o) => o.slots.layer).length >= 10) out.push('layer_master');
  const black = (o: Outfit) => pieces(o).filter((i) => i.colors[0] === 'black').length >= 2;
  const recent = worn.filter((o) => daysBetween(o.date, today) < 7);
  if (recent.filter(black).length >= 5) out.push('all_black');
  if (worn.filter((o) => pieces(o).some((i) => COLOR[i.colors[0]] && !COLOR[i.colors[0]].neutral)).length >= 5) out.push('colour_brave');
  if (worn.some((o) => pieces(o).some((i) => {
    const prev = worn.filter((w) => w.date < o.date && Object.values(w.slots).includes(i.id)).map((w) => w.date).sort().pop();
    const ref = prev ?? i.createdAt.slice(0, 10);
    return daysBetween(ref, o.date) >= 60;
  }))) out.push('ghost_revival');
  if (spins >= 100) out.push('spins_100');
  return out;
}

function longestStreak(dates: string[], frozen: string[]): number {
  const set = new Set(dates);
  const ice = new Set(frozen);
  let best = 0;
  for (const d of set) {
    if (set.has(addDays(d, -1)) || ice.has(addDays(d, -1))) continue; // not a run start
    let n = 0;
    let x = d;
    while (set.has(x) || ice.has(x)) {
      if (set.has(x)) n++;
      x = addDays(x, 1);
    }
    best = Math.max(best, n);
  }
  return best;
}

/** Monday of the week containing `date`, used as the recap key. */
export function weekKey(date: string) {
  return addDays(date, -weekday(date));
}
