import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clusterColors, clusterWithoutMask, deltaE2000, familiesOf, looksPatterned } from '../src/domain/color';

const px = (cols: number[][], n = 600) => {
  const a: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = cols[i % cols.length];
    a.push(c[0] + ((i * 7) % 9) - 4, c[1] + ((i * 5) % 9) - 4, c[2] + ((i * 3) % 9) - 4);
  }
  return a;
};

test('CIEDE2000 matches the Sharma et al. reference pair', () => {
  assert.ok(Math.abs(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]) - 2.0425) < 1e-3);
});

test('solid colours land in the right family', () => {
  assert.deepEqual(familiesOf(clusterColors(px([[34, 48, 79]]))), ['navy']);
  assert.deepEqual(familiesOf(clusterColors(px([[214, 164, 42]]))), ['mustard']);
  assert.deepEqual(familiesOf(clusterColors(px([[79, 110, 149]]))), ['denim']);
});

test('two-colour stripes keep both; three big clusters look patterned', () => {
  assert.deepEqual(new Set(familiesOf(clusterColors(px([[200, 53, 44], [247, 246, 242]])))), new Set(['red', 'white']));
  assert.equal(looksPatterned(clusterColors(px([[200, 53, 44], [27, 27, 27], [60, 120, 60]]))), true);
});

test('no mask: the border colour is treated as background and removed', () => {
  const bg = [214, 206, 190], navy = [36, 52, 92], white = [240, 238, 232];
  const pixels: number[] = [];
  for (let i = 0; i < 2500; i++) {
    const c = i % 10 < 4 ? bg : i % 10 < 8 ? navy : white;
    pixels.push(c[0] + (i % 7) - 3, c[1] + (i % 5) - 2, c[2] + (i % 3) - 1);
  }
  const border: number[] = [];
  for (let i = 0; i < 300; i++) border.push(bg[0] + (i % 7) - 3, bg[1] + (i % 5) - 2, bg[2]);
  assert.deepEqual(familiesOf(clusterWithoutMask(pixels, border)), ['navy', 'white']);
});
