import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPhotoAnalysis, photoVersion } from '../src/domain/photo-draft';
import { demoCloset } from '../src/domain/demo';
import { canSavePhoto, photoQualityIssues, requiresRetake } from '../src/domain/photo-quality';
test('unreadable and non-clothing photos require a retake', () => {
  for (const code of ['blurry', 'dark', 'bright', 'tiny', 'not_clothing', 'no_subject', 'low_resolution']) assert.equal(requiresRetake([{ code, message: 'Retake' }]), true);
  assert.equal(requiresRetake([]), false);
});
test('saving requires completed ML, a cut-out, colours and confirmation', () => {
  assert.equal(canSavePhoto('ready', false, false, ['navy'], true), true);
  for (const status of ['needs_retake', 'unavailable', undefined] as const) assert.equal(canSavePhoto(status, false, false, ['navy'], true), false);
  assert.equal(canSavePhoto('ready', true, false, ['navy'], true), false);
  assert.equal(canSavePhoto('ready', false, true, ['navy'], true), false);
  assert.equal(canSavePhoto('ready', false, false, [], true), false);
  assert.equal(canSavePhoto('ready', false, false, ['navy'], false), false);
});

test('rejected photos keep their original identity and do not acquire guessed attributes', () => {
  const item = { ...demoCloset()[0], name: 'New piece', originalImageUri: 'original.jpg', imageUri: 'original.jpg' };
  const result = applyPhotoAnalysis(item, { status: 'needs_retake', category: 'jeans', colors: ['blue'], stickerUri: 'untrusted-cutout.png', hints: {}, issues: [{ code: 'blurry', message: 'Retake' }], suggested: {} });
  assert.equal(result.name, 'New piece');
  assert.equal(result.category, item.category);
  assert.equal(result.imageUri, 'original.jpg');
  assert.equal(result.cutout, false);
  assert.equal(result.suggested?.pipelineStatus, 'needs_retake');
});

test('choosing the original preserves its colours and the alternate cut-out', () => {
  const item = { ...demoCloset()[0], imageUri: 'cutout.png', originalImageUri: 'original.jpg', cutoutImageUri: 'cutout.png', cutout: true };
  const selected = photoVersion(item, true);
  assert.equal(selected.imageUri, 'original.jpg');
  assert.equal(selected.cutout, false);
  assert.equal(selected.cutoutImageUri, 'cutout.png');
  assert.equal(photoVersion(item, false).imageUri, 'cutout.png');
  assert.equal(item.cutout, true, 'preview choice must not mutate the processed version');
});

test('studio photo is the default and all three photo versions remain selectable', () => {
  const original = { ...demoCloset()[0], imageUri: 'original.jpg', originalImageUri: 'original.jpg' };
  const item = applyPhotoAnalysis(original, { status: 'ready', studioUri: 'studio.png', stickerUri: 'cutout.png', colors: ['pink', 'green'], issues: [], hints: {}, suggested: {} });
  assert.equal(item.imageUri, 'studio.png');
  assert.equal(item.cutout, false);
  assert.equal(item.cutoutImageUri, 'cutout.png');
  assert.equal(photoVersion(item, false).imageUri, 'studio.png');
  const transparent = photoVersion(item, false, true);
  assert.equal(transparent.imageUri, 'cutout.png');
  assert.equal(transparent.cutout, true);
  assert.equal(photoVersion(transparent, false).imageUri, 'studio.png');
  assert.equal(photoVersion(item, true).imageUri, 'original.jpg');
  assert.equal(item.colors.join(','), 'pink,green');
});

test('ecommerce provenance distinguishes generated photos from basic layouts', () => {
  const item = { ...demoCloset()[0], imageUri: 'original.jpg', originalImageUri: 'original.jpg' };
  const base = { status: 'ready' as const, stickerUri: 'cutout.png', studioUri: 'result.png', colors: ['pink'], issues: [], hints: {}, suggested: {} };
  assert.equal(applyPhotoAnalysis(item, base).studioGenerated, false);
  const generated = applyPhotoAnalysis(item, { ...base, studioGenerated: true });
  assert.equal(generated.studioGenerated, true);
  assert.equal(photoVersion(generated, true).imageUri, 'original.jpg');
});

test('on-device quality gate flags blur, exposure and low resolution', () => {
  assert.deepEqual(photoQualityIssues({ sharpness: 400, brightness: 0.5, width: 1200, height: 1600 }), []);
  assert.deepEqual(photoQualityIssues({ sharpness: 12, brightness: 0.5 }).map((i) => i.code), ['blurry']);
  assert.deepEqual(photoQualityIssues({ sharpness: 400, brightness: 0.05 }).map((i) => i.code), ['dark']);
  assert.deepEqual(photoQualityIssues({ sharpness: 400, brightness: 0.99 }).map((i) => i.code), ['bright']);
  assert.deepEqual(photoQualityIssues({ sharpness: 400, brightness: 0.5, width: 200, height: 300 }).map((i) => i.code), ['low_resolution']);
  assert.deepEqual(photoQualityIssues({ sharpness: 0, brightness: 0 }), [], 'unmeasured values never block a photo');
  assert.deepEqual(photoQualityIssues(null), []);
});
