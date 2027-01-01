import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, today } from '../src/domain/dates';
import { dailyMissions, LEVELS, styleLevel, sweptToday, totalChips } from '../src/domain/quests';
import { wearReward } from '../src/domain/rewards';
import type { Item, Outfit } from '../src/domain/types';

const date = today();
const item = (id: string, category: string, extra: Partial<Item> = {}): Item => ({ id, name: id, category, colors: ['white'], pattern: 'plain', style: 'minimal', warmth: 2, rainOk: true, wearCount: 0, neverPairWith: [], createdAt: addDays(date, -10) + 'T09:00:00.000Z', ...extra });
const closet = [item('tee', 'tshirt'), item('jeans', 'jeans'), item('sneakers', 'sneakers')];
const look = (day: string, extra: Partial<Outfit> = {}): Outfit => ({ id: day, date: day, slots: { top: 'tee', bottom: 'jeans', shoes: 'sneakers' }, reason: '', notes: [], band: 'butter', state: 'proposed', features: [], alternatives: {}, createdAt: day, ...extra });

test('levels climb with chips and report progress to the next one', () => {
  assert.deepEqual(styleLevel(0), { level: 1, title: 'Newcomer', nextTitle: 'Regular', toGo: 60, progress: 0 });
  const mid = styleLevel(105);
  assert.equal(mid.title, 'Regular');
  assert.equal(mid.toGo, 45);
  assert.equal(mid.progress, 0.5);
  const top = styleLevel(99999);
  assert.equal(top.level, LEVELS.length);
  assert.equal(top.nextTitle, null);
  assert.equal(top.progress, 1);
});

test('three missions a day, the first is always wearing the look', () => {
  for (let k = 0; k < 14; k++) {
    const d = addDays(date, k);
    const m = dailyMissions({ date: d, items: closet, outfits: [] });
    assert.equal(m.length, 3);
    assert.equal(m[0].id, 'wear');
    assert.equal(new Set(m.map((x) => x.id)).size, 3);
    assert.ok(m.every((x) => !x.done));
  }
});

test('missions complete from what actually happened', () => {
  const seen = new Set<string>();
  for (let k = 0; k < 14; k++) {
    const d = addDays(date, -k);
    const outfits = [look(d, { state: 'worn', match: { score: 93 } as any })];
    const items = [...closet, item('new', 'shirt', { createdAt: new Date(`${d}T12:00:00`).toISOString() })];
    const m = dailyMissions({ date: d, items, outfits, pinned: { id: 'tee', date: addDays(d, 1) } });
    assert.ok(sweptToday(m), `every mission is done on ${d}`);
    m.forEach((x) => seen.add(x.id));
  }
  assert.ok(seen.has('match') && seen.has('pin') && seen.has('add'), 'the optional missions rotate');
});

test('a forgotten piece always gets a mission, and reviving it completes it', () => {
  const ghost = item('coat', 'coat', { createdAt: addDays(date, -90) + 'T09:00:00.000Z', wearCount: 1, lastWorn: addDays(date, -80) });
  const before = dailyMissions({ date, items: [...closet, ghost], outfits: [] });
  assert.equal(before[1].id, 'ghost');
  assert.equal(before[1].itemId, 'coat');
  assert.match(before[1].label, /coat/);
  const worn = look(date, { state: 'worn', slots: { top: 'tee', bottom: 'jeans', shoes: 'sneakers', layer: 'coat' } });
  const after = dailyMissions({ date, items: [...closet, { ...ghost, lastWorn: date, wearCount: 2 }], outfits: [worn] });
  assert.ok(after.find((x) => x.id === 'ghost')!.done);
});

test('chips add up from wears, match bonuses, weekly bonuses and sweeps', () => {
  const plain = look(date, { state: 'worn' });
  const matched = look(date, { state: 'worn', match: { score: 91 } as any });
  assert.equal(wearReward(plain, [plain], closet).chips, 20);
  assert.equal(wearReward(matched, [matched], closet).chips, 30);
  assert.match(wearReward(matched, [matched], closet).label, /match \+10/);
  assert.equal(totalChips([matched], closet, {}), 30);
  assert.equal(totalChips([matched], closet, { weeklyBonuses: ['w1'], sweeps: [date, addDays(date, -1)] }), 180);
});

test('after the look is logged, only missions that can still be finished remain', () => {
  const ghost = item('coat', 'coat', { createdAt: addDays(date, -90) + 'T09:00:00.000Z', wearCount: 1, lastWorn: addDays(date, -80) });
  const worn = look(date, { state: 'worn', match: { score: 74 } as any });
  const m = dailyMissions({ date, items: [...closet, ghost], outfits: [worn] });
  assert.deepEqual(m.map((x) => x.id).sort(), ['add', 'pin', 'wear']);
});

test('tomorrow’s look is never planned in advance, so the pin mission is the only way to shape it', () => {
  for (let k = 0; k < 14; k++) {
    const m = dailyMissions({ date: addDays(date, k), items: closet, outfits: [] });
    assert.ok(m.every((x) => !/plan/i.test(x.label)));
  }
});
