import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wardrobeExport } from '../src/domain/export';
import { demoCloset } from '../src/domain/demo';
import { initialTaste } from '../src/domain/engine';
import type { Outfit, Profile } from '../src/domain/types';

test('export excludes connection credentials and precise location without mutating live preferences', () => {
  const profile = { name: 'Example', serverUrl: 'https://private.example', serverToken: 'secret-export-regression', location: { lat: 12.34, lon: 56.78 } } as Profile & Record<string, unknown>;
  const data = wardrobeExport({ profile, items: [], outfits: [], taste: initialTaste() });
  const encoded = JSON.stringify(data);
  for (const privateValue of ['secret-export-regression', 'private.example', '12.34', '56.78']) assert.ok(!encoded.includes(privateValue));
  assert.equal(data.profile.name, 'Example');
  assert.equal(profile.serverToken, 'secret-export-regression');
  assert.equal(profile.location?.lat, 12.34);
});

test('export preserves wardrobe records and learned preferences in versioned JSON', () => {
  const items = demoCloset();
  items[0] = { ...items[0], imageUri: 'file:///photos/example.png', neverPairWith: [items[1].id], archived: true };
  const taste = initialTaste();
  taste.n = 12;
  const data = JSON.parse(JSON.stringify(wardrobeExport({ profile: { name: 'Example' } as Profile, items, outfits: [], taste }, '2026-10-21T12:00:00Z')));
  assert.equal(data.schemaVersion, 1);
  assert.equal(data.exportedAt, '2026-10-21T12:00:00Z');
  assert.deepEqual(data.items, items);
  assert.deepEqual(data.taste, taste);
});

test('export cannot reveal a future look before local midnight', () => {
  const outfits = ['2026-12-31', '2027-01-01'].map((date) => ({ date, state: 'worn' } as Outfit));
  const state = { profile: {} as Profile, items: [], outfits, taste: initialTaste() };
  const before = new Date(2026, 11, 31, 23, 59).toISOString();
  const after = new Date(2027, 0, 1, 0, 0).toISOString();
  assert.deepEqual(wardrobeExport(state, before).outfits, [outfits[0]]);
  assert.deepEqual(wardrobeExport(state, after).outfits, outfits);
});
