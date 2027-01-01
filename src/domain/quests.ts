// Daily missions and style levels. Small positive goals that are worked out
// from what the user has already done: no timers, no penalties, nothing lost by
// skipping a day.
import { addDays, seeded, ymd } from './dates';
import { ghosts } from './engine';
import { chipsEarned, wearReward } from './rewards';
import type { Item, Outfit, Profile } from './types';

export const SWEEP_CHIPS = 25;
export const MATCH_TARGET = 90;

/** Every chip the user has earned: wears, weekly bonuses and mission sweeps. */
export function totalChips(outfits: Outfit[], items: Item[], profile: Pick<Profile, 'weeklyBonuses' | 'sweeps'>) {
  return chipsEarned(outfits, items) + (profile.weeklyBonuses?.length ?? 0) * 100 + (profile.sweeps?.length ?? 0) * SWEEP_CHIPS;
}

export const LEVELS = [
  { at: 0, title: 'Newcomer' },
  { at: 60, title: 'Regular' },
  { at: 150, title: 'Mixer' },
  { at: 300, title: 'Stylist' },
  { at: 500, title: 'Tastemaker' },
  { at: 800, title: 'Curator' },
  { at: 1200, title: 'Trendsetter' },
  { at: 1800, title: 'Icon' },
  { at: 2600, title: 'Legend' },
] as const;

export type StyleLevel = {
  /** 1-based. */
  level: number;
  title: string;
  /** Title of the next level, or null at the top. */
  nextTitle: string | null;
  /** Chips still needed for the next level (0 at the top). */
  toGo: number;
  /** 0–1 through the current level. */
  progress: number;
};

export function styleLevel(chips: number): StyleLevel {
  let k = 0;
  while (k + 1 < LEVELS.length && chips >= LEVELS[k + 1].at) k++;
  const next = LEVELS[k + 1];
  return {
    level: k + 1,
    title: LEVELS[k].title,
    nextTitle: next?.title ?? null,
    toGo: next ? next.at - chips : 0,
    progress: next ? Math.min(1, Math.max(0, (chips - LEVELS[k].at) / (next.at - LEVELS[k].at))) : 1,
  };
}

export type MissionId = 'wear' | 'match' | 'ghost' | 'pin' | 'add';
export type Mission = {
  id: MissionId;
  label: string;
  hint: string;
  /** Shown as the reward, e.g. "+20". */
  reward: string;
  done: boolean;
  /** The piece this mission is about, when there is one. */
  itemId?: string;
};

type MissionInput = { date: string; items: Item[]; outfits: Outfit[]; pinned?: Profile['pinnedItem'] };

/**
 * Three missions for the day: wearing today's look, plus two that rotate with
 * the date and with what the closet makes possible.
 */
export function dailyMissions({ date, items, outfits, pinned }: MissionInput): Mission[] {
  const todays = outfits.find((o) => o.date === date && o.state !== 'rejected');
  const worn = todays?.state === 'worn' ? todays : undefined;
  const missions: Mission[] = [{
    id: 'wear', label: 'Wear today’s look', hint: 'Log it to keep your streak going', reward: '+20', done: !!worn,
  }];

  const pool: Mission[] = [];
  const ghost = ghosts(items, date)[0];
  const revived = !!worn && wearReward(worn, outfits, items).bounty;
  // Once today's look is logged, only missions that can still be finished stay on the list.
  if (revived || (ghost && !worn)) pool.push({
    id: 'ghost',
    label: revived || !ghost ? 'Bring back a forgotten piece' : `Bring back the ${ghost.name.toLowerCase()}`,
    hint: 'Unworn for 60 days or more',
    reward: '+50', done: revived, itemId: revived ? undefined : ghost?.id,
  });
  const matched = (todays?.match?.score ?? 0) >= MATCH_TARGET;
  if (matched || !worn) pool.push({
    id: 'match', label: `Land a ${MATCH_TARGET}+ match`, hint: 'Swap pieces until the ring gets there',
    reward: '+10', done: matched,
  });
  const tomorrow = addDays(date, 1);
  // Tomorrow's look stays a surprise; the user can only nudge it with one piece.
  pool.push({
    id: 'pin', label: 'Pick a piece for tomorrow', hint: 'Tomorrow’s surprise look is built around it',
    reward: '', done: pinned?.date === tomorrow,
  });
  pool.push({
    id: 'add', label: 'Add one new piece', hint: 'More pieces, more combinations',
    reward: '', done: items.some((i) => ymd(new Date(i.createdAt)) === date),
  });

  // The forgotten piece always makes the list; the rest rotate by date.
  const first = pool[0].id === 'ghost' ? [pool.shift()!] : [];
  const offset = Math.floor(seeded(date) * pool.length);
  const rotated = [...pool.slice(offset), ...pool.slice(0, offset)];
  return [...missions, ...first, ...rotated].slice(0, 3);
}

/** True when every mission for the day is done. */
export function sweptToday(missions: Mission[]) {
  return missions.length > 0 && missions.every((m) => m.done);
}
