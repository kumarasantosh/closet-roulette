import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoCloset } from '../src/domain/demo';
import { initialTaste, spin } from '../src/domain/engine';
import { today, addDays } from '../src/domain/dates';
import { fallbackWeek } from '../src/domain/weather';
import { validSlots, canWear, canRevealDay, revealedLook, visibleOutfits } from '../src/domain/outfit-actions';
import { applyPhotoAnalysis } from '../src/domain/photo-draft';
import type { Profile, Item } from '../src/domain/types';
const date = today();
const items = demoCloset();
const profile = { thermalMu: 0, thermalVar: 4, occasions: [], vibes: [] } as unknown as Profile;
const context = { date, profile, items, history: [], weather: fallbackWeek()[date], taste: initialTaste(), greedy: true };

test('dress locks cannot be replaced by a top and bottom combination', () => {
  const dress = { ...items[0], id: 'dress-lock', category: 'dress' };
  const result = spin({ ...context, items: [...items, dress], locks: { one_piece: dress.id } });
  assert.ok(result.ok);
  assert.equal(result.outfit.slots.one_piece, dress.id);
  assert.equal(result.outfit.slots.top, undefined);
  assert.equal(result.outfit.locks?.one_piece, dress.id);
});
test('unavailable and wrong-slot locks fail rather than silently substituting', () => {
  const top = items.find((i) => i.category === 'tshirt')!;
  for (const patch of [{ archived: true }, { laundryUntil: addDays(date, 2) }]) {
    const result = spin({ ...context, items: items.map((i) => i.id === top.id ? { ...i, ...patch } : i), locks: { top: top.id } });
    assert.equal(result.ok, false);
  }
  assert.equal(spin({ ...context, locks: { shoes: top.id } }).ok, false);
});
test('a fully avoided slot stays missing even through relaxed fallback', () => {
  const avoid = items.filter((i) => i.category === 'sneakers' || i.category === 'boots' || i.category === 'sandals').map((i) => i.id);
  const result = spin({ ...context, items: items.filter((i) => !['heels', 'loafers', 'formal_shoes'].includes(i.category)), avoid });
  assert.equal(result.ok, false);
});
test('wear is only valid once, today, with available non-conflicting pieces', () => {
  const result = spin(context);
  assert.ok(result.ok);
  const outfit = result.outfit;
  assert.equal(canWear(outfit, [outfit], items, date), true);
  assert.equal(canWear({ ...outfit, state: 'worn' }, [outfit], items, date), false);
  assert.equal(canWear(outfit, [{ ...outfit, id: 'other-worn', state: 'worn' }], items, date), false);
  assert.equal(canWear({ ...outfit, date: addDays(date, 1) }, [], items, date), false);
  const ids = Object.values(outfit.slots);
  assert.equal(validSlots(outfit.slots, items.map((i) => i.id === ids[0] ? { ...i, neverPairWith: [ids[1]!] } : i), date), false);
  assert.equal(canWear(outfit, [], items.map((i) => i.id === ids[0] ? { ...i, archived: true } : i), date), false);
});
test('photo analysis saves cut-out and search embedding while preserving edits', () => {
  const item = { ...items[0], name: 'My edited name', colors: ['red'], category: 'shirt', originalImageUri: 'original.jpg', imageUri: 'original.jpg' } as Item;
  const result = applyPhotoAnalysis(item, { stickerUri: 'cutout.png', category: 'jeans', colors: ['blue'], pattern: 'plain', suggested: { raw: 1 }, embedding: [1, 2], issues: [{ code: 'dark', message: 'Too dark' }], hints: {} }, ['name', 'colors', 'category']);
  assert.equal(result.name, 'My edited name');
  assert.equal(result.category, 'shirt');
  assert.deepEqual(result.colors, ['red']);
  assert.equal(result.imageUri, 'cutout.png');
  assert.equal(result.originalImageUri, 'original.jpg');
  assert.equal(result.cutout, true);
  assert.deepEqual(result.embedding, [1, 2]);
  assert.equal((result.suggested?.issues as unknown[]).length, 1);
});

test('constraint validation remains responsive with a 500-piece closet', () => {
  const wardrobe = Array.from({ length: 500 }, (_, k) => ({ ...items[k % items.length], id: `large-${k}`, neverPairWith: [] }));
  const start = performance.now();
  const result = spin({ ...context, items: wardrobe });
  assert.ok(result.ok);
  assert.ok(performance.now() - start < 500, '500-piece engine under 500 ms in development tests');
  assert.ok(validSlots(result.outfit.slots, wardrobe, date));
});

test('future days stay a surprise until they arrive', () => {
  const tomorrow = addDays(date, 1);
  assert.equal(canRevealDay(date, date), true);
  assert.equal(canRevealDay(addDays(date, -3), date), true);
  assert.equal(canRevealDay(tomorrow, date), false);
  const look = (d: string, createdOn: string, state: 'proposed' | 'worn' = 'proposed') =>
    ({ id: d + createdOn, date: d, slots: {}, state, createdAt: new Date(`${createdOn}T09:00:00`).toISOString() }) as any;
  assert.equal(revealedLook(look(tomorrow, date), date), false, 'a look for tomorrow is hidden today');
  assert.equal(revealedLook(look(tomorrow, date), tomorrow), false, 'a look planned ahead is not shown when its day comes');
  assert.equal(revealedLook(look(tomorrow, tomorrow), tomorrow), true, 'a look revealed on its day is shown');
  assert.equal(revealedLook(look(date, addDays(date, -1), 'worn'), date), true, 'logged looks are always shown');
});

test('history and widgets exclude future records across local New Year, even when marked worn', () => {
  const result = spin(context);
  assert.ok(result.ok);
  const logged = { ...result.outfit, state: 'worn' as const, date: '2026-12-31' };
  const future = { ...logged, date: '2027-01-01' };
  const planned = { ...result.outfit, date: future.date, createdAt: new Date(2026, 11, 31, 23, 59).toISOString() };
  const records = [planned, future, logged];
  assert.deepEqual(visibleOutfits(records, logged.date), [logged]);
  assert.deepEqual(visibleOutfits(records, future.date), [future, logged]);
  assert.equal(records.length, 3);
});
