import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, today } from '../src/domain/dates';
import { dailySpins, chipsEarned, wearReward } from '../src/domain/rewards';
import type { Item, Outfit } from '../src/domain/types';

const date = today();
const items: Item[] = [{ id: 'top', name: 'Tee', category: 'tshirt', colors: ['white'], pattern: 'plain', style: 'minimal', warmth: 1, rainOk: true, wearCount: 1, createdAt: addDays(date, -20), neverPairWith: [] }];
const look = (day: string, slots = { top: 'top' }): Outfit => ({ id: day, date: day, slots, reason: '', notes: [], band: 'butter', state: 'worn', features: [], alternatives: {}, createdAt: day });

test('spin allowance starts fresh each local day', () => {
  assert.equal(dailySpins({ spinDate: addDays(date, -1), spinsToday: 3 }), 0);
  assert.equal(dailySpins({ spinDate: date, spinsToday: 3 }), 3);
  assert.equal(dailySpins({}), 0);
});
test('new pairs, repeat pairs and comebacks earn the stated rewards', () => {
  const current = look(date);
  assert.equal(wearReward(current, [current], items).chips, 20);
  assert.equal(wearReward(current, [look(addDays(date, -1)), current], items).chips, 15);
  assert.equal(wearReward(current, [look(addDays(date, -3)), current], items).chips, 30);
});
test('bounty is based on the last wear before that outfit, ignoring future wears', () => {
  const oldItems = [{ ...items[0], createdAt: addDays(date, -90), lastWorn: date }];
  const current = look(date);
  const history = [look(addDays(date, -65)), current, look(addDays(date, 1))];
  assert.equal(wearReward(current, history, oldItems).chips, 50);
});
test('chip balance includes only logged looks and stays stable when history order changes', () => {
  const history = [look(date), look(addDays(date, -1))];
  assert.equal(chipsEarned(history, items), 35);
  assert.equal(chipsEarned([...history].reverse(), items), 35);
  assert.equal(chipsEarned([...history, { ...look(addDays(date, 1)), state: 'proposed' }], items), 35);
});
