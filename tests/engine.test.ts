import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoCloset, demoHistory } from '../src/domain/demo';
import { initialTaste, learnFromOutfit, spin, updateThermal } from '../src/domain/engine';
import { fallbackWeek } from '../src/domain/weather';
import { today } from '../src/domain/dates';
import { CATEGORY } from '../src/domain/catalog';

const { items, outfits } = demoHistory(demoCloset());
const profile: any = { onboarded: true, name: '', vibes: ['Minimal'], thermalMu: 0, thermalVar: 4, occasions: ['office'], spinHour: 7, spinMinute: 30, units: 'metric', sound: true, haptics: true, streakFreezes: 0 };
const base = fallbackWeek()[today()];
const slotOf = (id?: string) => CATEGORY[items.find((i) => i.id === id)!.category].slot;
const weather = (feels: number, extra: object = {}) => ({ ...base, feels, feelsMin: feels - 4, feelsMax: feels + 2, rain: 0, condition: 'clear' as const, ...extra });

test('every spin is a complete, valid outfit and is fast', () => {
  for (let i = 0; i < 30; i++) {
    const t0 = performance.now();
    const r = spin({ date: today(), weather: weather(5 + i), profile, items, history: outfits, taste: initialTaste() });
    assert.ok(performance.now() - t0 < 200, 'spin under 200 ms');
    assert.ok(r.ok);
    const s = r.outfit.slots;
    assert.ok(s.shoes);
    assert.ok(s.one_piece || (s.top && s.bottom));
    for (const [slot, id] of Object.entries(s)) {
      const real = slotOf(id);
      assert.ok(real === slot || (slot === 'layer' && real === 'top'), `${slot} holds a ${real}`);
    }
  }
});

test('weather rules: no shorts or sandals in the cold, rain-safe shoes in the rain, layers when it gets cold', () => {
  for (let i = 0; i < 15; i++) {
    const cold = spin({ date: today(), weather: weather(-2), profile, items, history: outfits, taste: initialTaste() });
    assert.ok(cold.ok);
    const cats = Object.values(cold.outfit.slots).map((id) => items.find((x) => x.id === id)!.category);
    assert.ok(!cats.includes('shorts') && !cats.includes('sandals'));
    assert.ok(cold.outfit.slots.layer, 'a layer below zero');
    const wet = spin({ date: today(), weather: weather(14, { rain: 80, condition: 'rain' }), profile, items, history: outfits, taste: initialTaste() });
    assert.ok(wet.ok);
    assert.ok(items.find((x) => x.id === wet.outfit.slots.shoes)!.rainOk);
  }
});

test('locks are respected', () => {
  const top = items.find((i) => i.name === 'Oxford shirt')!.id;
  const r = spin({ date: today(), weather: weather(16), profile, items, history: outfits, taste: initialTaste(), locks: { top } });
  assert.ok(r.ok && r.outfit.slots.top === top);
});

test('missing slots are reported, not faked', () => {
  const noShoes = items.filter((i) => CATEGORY[i.category].slot !== 'shoes');
  const r = spin({ date: today(), weather: weather(16), profile, items: noShoes, history: [], taste: initialTaste() });
  assert.equal(r.ok, false);
  assert.deepEqual((r as any).missing, ['shoes']);
});

test('thermal model moves toward "runs cold" and tightens', () => {
  const a = updateThermal(0, 4, 'too_cold');
  assert.ok(a.mu > 1 && a.variance < 4);
  const b = updateThermal(a.mu, a.variance, 'too_warm');
  assert.ok(b.mu < a.mu);
});

test('wearing an outfit raises its posterior score', () => {
  const t0 = initialTaste();
  const x = [1, 1, 1, 1, 1, 1, 1, 0, 0, 0];
  const t1 = learnFromOutfit(t0, x, 'worn');
  const dot = (w: number[]) => w.reduce((s, v, i) => s + v * x[i], 0);
  assert.ok(dot(t1.mean) > dot(t0.mean));
  assert.ok(t1.cov[0][0] < t0.cov[0][0]);
});
