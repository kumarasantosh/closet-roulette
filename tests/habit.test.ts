import { test } from 'node:test';
import assert from 'node:assert/strict';
import { earnedBadges, reconcileStreak, streakWithFreezes } from '../src/domain/habit';
import { addDays } from '../src/domain/dates';

const T = '2026-10-18';
const worn = (d: string, extra: object = {}) =>
  ({ id: d, date: d, slots: { top: 'a' }, state: 'worn', band: 'mint', reason: '', notes: [], features: [], alternatives: {}, createdAt: d, ...extra }) as any;
const days = (...k: number[]) => k.map((n) => worn(addDays(T, -n)));

test('streak counts through yesterday when today is not worn yet', () => {
  assert.equal(streakWithFreezes(days(1, 2, 3, 4, 5), T), 5);
});

test('a gap breaks the streak, a frozen day bridges it without adding', () => {
  const h = days(1, 2, 4, 5);
  assert.equal(streakWithFreezes(h, T), 2);
  assert.equal(streakWithFreezes(h, T, [addDays(T, -3)]), 4);
});

test('a missed yesterday spends a freeze; no freeze means no patch', () => {
  const h = days(2, 3, 4);
  const p = reconcileStreak({ streakFreezes: 1, frozenDays: [] } as any, h, T)!;
  assert.equal(p.streakFreezes, 0);
  assert.ok(p.frozenDays!.includes(addDays(T, -1)));
  assert.equal(streakWithFreezes(h, T, p.frozenDays), 3);
  assert.equal(reconcileStreak({ streakFreezes: 0 } as any, h, T), null);
});

test('pausing the streak covers missed days for free', () => {
  const p = reconcileStreak({ streakFreezes: 0, streakPaused: true } as any, days(2, 3), T)!;
  assert.ok(p.frozenDays!.includes(addDays(T, -1)));
});

test('a 7-day run earns one freeze, exactly once', () => {
  const h = days(0, 1, 2, 3, 4, 5, 6);
  const p = reconcileStreak({ streakFreezes: 0 } as any, h, T)!;
  assert.equal(p.streakFreezes, 1);
  assert.equal(reconcileStreak({ streakFreezes: 1, frozenDays: p.frozenDays } as any, h, T), null);
});

test('badges follow the history', () => {
  const items = [
    { id: 'a', category: 'shirt', colors: ['red'], createdAt: '2026-01-01', rainOk: true },
    { id: 's', category: 'boots', colors: ['black'], createdAt: '2026-01-01', rainOk: true },
  ] as any;
  const h = days(0, 1, 2, 3, 4, 5, 6).map((o, i) => ({ ...o, slots: { top: 'a', shoes: 's' }, weather: { rain: i === 0 ? 80 : 0 } }));
  assert.deepEqual(earnedBadges(h, items, 3, T).sort(), ['colour_brave', 'ghost_revival', 'rain_ready', 'streak_7']);
  assert.deepEqual(earnedBadges([], items, 100, T), ['spins_100']);
});
