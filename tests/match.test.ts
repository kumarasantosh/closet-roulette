import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY } from '../src/domain/catalog';
import { bestPartners, bestSwap, colourPair, formalityOf, matchItems, matchParts, pairScore } from '../src/domain/match';
import { initialTaste, MATCH_FLOOR, rescore, spin } from '../src/domain/engine';
import { demoCloset, demoHistory } from '../src/domain/demo';
import { fallbackWeek } from '../src/domain/weather';
import { today } from '../src/domain/dates';
import type { Item, Profile } from '../src/domain/types';

const testProfile: Profile = {
  onboarded: true, name: '', vibes: [], thermalMu: 0, thermalVar: 4, occasions: [],
  spinHour: 7, spinMinute: 30, units: 'metric', sound: true, haptics: true, streakFreezes: 0,
};

let n = 0;
const piece = (category: string, colors: string[], extra: Partial<Item> = {}): Item => ({
  id: `p${n++}`, name: `${colors[0]} ${category}`, category, colors, pattern: 'plain', style: 'minimal',
  warmth: CATEGORY[category].warmth, rainOk: true, wearCount: 0, neverPairWith: [], createdAt: '2026-01-01T00:00:00.000Z', ...extra,
});
const score = (...items: Item[]) => matchItems(items).score;

test('colour pairs follow the colour wheel', () => {
  assert.equal(colourPair('black', 'white').score, 1);
  assert.equal(colourPair('navy', 'tan').kind, 'complement');
  assert.ok(colourPair('navy', 'tan').score >= 0.95);
  assert.equal(colourPair('blue', 'orange').kind, 'complement');
  assert.equal(colourPair('sky', 'pink').kind, 'pastel');
  assert.equal(colourPair('olive', 'rust').kind, 'earth');
  assert.equal(colourPair('white', 'red').kind, 'pop');
  assert.ok(colourPair('red', 'yellow').score < 0.5, 'red with yellow clashes');
  assert.ok(colourPair('black', 'navy').score < 0.8, 'black with navy is a near miss');
  assert.ok(colourPair('tan', 'orange').score < 0.8, 'muddy near match');
  // Symmetric, and every family is covered.
  assert.equal(colourPair('teal', 'rust').score, colourPair('rust', 'teal').score);
  assert.ok(colourPair('unknown-colour', 'red').score > 0);
});

test('classic outfits score high, clashing ones low', () => {
  const casual = score(piece('tshirt', ['white']), piece('jeans', ['denim'], { style: 'street' }), piece('sneakers', ['white']));
  const office = score(piece('shirt', ['sky'], { style: 'classic' }), piece('trousers', ['navy'], { style: 'classic' }), piece('loafers', ['brown'], { style: 'classic' }));
  const clash = score(
    piece('shirt', ['red', 'yellow'], { pattern: 'floral', style: 'boho' }),
    piece('trousers', ['green'], { pattern: 'checked', style: 'formal' }),
    piece('sneakers', ['orange'], { style: 'sporty' }),
  );
  assert.ok(casual >= 88, `tee, jeans and sneakers: ${casual}`);
  assert.ok(office >= 88, `shirt, trousers and loafers: ${office}`);
  assert.ok(clash < 60, `clashing look: ${clash}`);
});

test('each part reacts to what it measures', () => {
  const tee = piece('tshirt', ['white']);
  const jeans = piece('jeans', ['black']);
  const sneakers = piece('sneakers', ['white']);
  const base = matchParts([tee, jeans, sneakers]);
  // Pattern: one print is a focal point, two loud prints compete.
  const floral = piece('shirt', ['pink', 'green'], { pattern: 'floral' });
  const checked = piece('trousers', ['grey'], { pattern: 'checked' });
  assert.equal(matchParts([floral, jeans, sneakers]).pattern, 1);
  assert.ok(matchParts([floral, checked, sneakers]).pattern < 0.5);
  // Formality: joggers with heels and a blazer is two dress codes.
  const mixed = matchParts([piece('blouse', ['white'], { style: 'formal' }), piece('joggers', ['grey'], { style: 'sporty' }), piece('heels', ['black'], { style: 'formal' })]);
  assert.ok(mixed.formality < 0.5 && mixed.formality < base.formality);
  assert.ok(formalityOf(piece('blazer', ['black'], { style: 'formal' })) > formalityOf(piece('hoodie', ['black'], { style: 'street' })));
  // Season: shorts under a winter coat.
  const coat = piece('coat', ['tan']);
  assert.ok(matchParts([tee, piece('shorts', ['khaki']), sneakers, coat]).season < 0.5);
  assert.equal(base.season, 1);
  // Style: sporty with formal is further apart than minimal with classic.
  assert.ok(matchParts([piece('tshirt', ['white'], { style: 'sporty' }), piece('trousers', ['black'], { style: 'formal' })]).style
    < matchParts([piece('tshirt', ['white'], { style: 'minimal' }), piece('trousers', ['black'], { style: 'classic' })]).style);
});

test('the score does not depend on the order of the pieces', () => {
  const a = piece('shirt', ['navy', 'white'], { pattern: 'striped' });
  const b = piece('trousers', ['beige']);
  const c = piece('loafers', ['brown']);
  const d = piece('blazer', ['charcoal']);
  assert.equal(matchParts([a, b, c, d]).raw.toFixed(6), matchParts([d, c, b, a]).raw.toFixed(6));
  assert.equal(pairScore(a, b), pairScore(b, a));
});

test('reports explain themselves', () => {
  const r = matchItems([piece('shirt', ['mustard']), piece('jeans', ['navy']), piece('sneakers', ['white'])]);
  assert.equal(r.harmony, 'Pop of colour');
  assert.match(r.headline, /mustard/);
  assert.ok(r.highlights.length >= 2 && r.highlights.length <= 3);
  assert.equal(r.palette.length, 3);
  assert.equal(r.cautions.length, 0);
  const bad = matchItems([piece('tshirt', ['red']), piece('trousers', ['yellow']), piece('sneakers', ['purple'])]);
  assert.ok(bad.cautions.length > 0 && bad.score < r.score);
});

test('partners and swaps are ranked by the matcher', () => {
  const shirt = piece('shirt', ['navy']);
  const chinos = piece('trousers', ['beige']);
  const loud = piece('trousers', ['purple'], { pattern: 'checked', style: 'sporty' });
  const otherTop = piece('tshirt', ['white']);
  const partners = bestPartners(shirt, [shirt, chinos, loud, otherTop]);
  assert.deepEqual(partners.map((p) => p.item.id), [chinos.id, loud.id], 'other tops are not partners; chinos rank first');
  const shoes = piece('sneakers', ['white']);
  const byId = new Map([shirt, chinos, loud, shoes].map((i) => [i.id, i]));
  const swap = bestSwap({ top: shirt.id, bottom: loud.id, shoes: shoes.id }, { bottom: [loud.id, chinos.id] }, byId);
  assert.ok(swap && swap.slot === 'bottom' && swap.id === chinos.id && swap.gain > 0);
  assert.equal(bestSwap({ top: shirt.id, bottom: chinos.id, shoes: shoes.id }, { bottom: [chinos.id, loud.id] }, byId), null);
  assert.equal(bestSwap({ top: shirt.id, bottom: loud.id, shoes: shoes.id }, { bottom: [chinos.id] }, byId, [], { bottom: loud.id }), null, 'held pieces are not swapped');
});

test('spins only offer looks that match, and say why', () => {
  const { items, outfits } = demoHistory(demoCloset());
  const profile: Profile = { ...testProfile, vibes: ['Minimal'] };
  const base = fallbackWeek()[today()];
  let total = 0;
  for (let i = 0; i < 40; i++) {
    const feels = 4 + (i % 12) * 2;
    const weather = { ...base, feels, feelsMin: feels - 4, feelsMax: feels + 2, rain: 0, condition: 'clear' as const };
    const input = { date: today(), weather, profile, items, history: outfits, taste: initialTaste() };
    const r = spin(input);
    assert.ok(r.ok);
    const m = r.outfit.match!;
    assert.ok(m.score >= MATCH_FLOOR * 100 - 5, `spin ${i} offered a ${m.score}: ${m.headline}`);
    assert.ok(m.headline.length > 0 && m.highlights.length > 0);
    assert.equal(rescore(input, r.outfit.slots).match.score, m.score, 'rescoring the same look gives the same match');
    total += m.score;
  }
  assert.ok(total / 40 >= 84, `average match ${total / 40}`);
});

test('fast enough to score every candidate', () => {
  const look = [piece('shirt', ['navy', 'white'], { pattern: 'striped' }), piece('trousers', ['beige']), piece('loafers', ['brown']), piece('blazer', ['charcoal']), piece('scarf', ['rust'])];
  const t0 = performance.now();
  for (let i = 0; i < 20000; i++) matchParts(look);
  assert.ok(performance.now() - t0 < 400, `20,000 looks took ${Math.round(performance.now() - t0)} ms`);
});

test('a print’s second colour counts: one that clashes lowers the match and is named', () => {
  const tied = matchItems([piece('blouse', ['white', 'pink'], { pattern: 'floral' }), piece('skirt', ['pink']), piece('sandals', ['white'])]);
  const clashing = matchItems([piece('blouse', ['white', 'orange'], { pattern: 'floral' }), piece('skirt', ['pink']), piece('sandals', ['white'])]);
  assert.ok(tied.score >= 90, `tied print ${tied.score}`);
  assert.ok(tied.score - clashing.score >= 10, `${tied.score} vs ${clashing.score}`);
  assert.equal(clashing.harmony, 'Colour clash');
  assert.ok(clashing.score < 84, 'a named clash is never a great match');
  assert.match(clashing.headline, /orange and pink/);
});

test('a plain piece’s trim colour matters less than a print’s', () => {
  const plainTrim = score(piece('tshirt', ['navy', 'yellow']), piece('trousers', ['red']), piece('sneakers', ['white']));
  const printed = score(piece('tshirt', ['navy', 'yellow'], { pattern: 'striped' }), piece('trousers', ['red']), piece('sneakers', ['white']));
  assert.ok(plainTrim > printed, `${plainTrim} vs ${printed}`);
});

test('colour verdicts agree with the colour story', () => {
  for (const [a, b] of [['red', 'yellow'], ['purple', 'red'], ['green', 'mustard']]) {
    const r = matchItems([piece('tshirt', [a]), piece('trousers', [b]), piece('sneakers', ['white'])]);
    assert.ok(r.harmony === 'Colour clash' || r.harmony === 'Bold colours', `${a}+${b}: ${r.harmony}`);
    assert.ok(r.score < 84, `${a}+${b} scored ${r.score}`);
  }
});

test('heavy knits with summer pieces are flagged', () => {
  const r = matchItems([piece('sweater', ['cream'], { style: 'classic' }), piece('shorts', ['navy']), piece('sneakers', ['white'])]);
  assert.ok(r.cautions.includes('Summer and winter pieces together'));
  assert.ok(r.score < 84, `${r.score}`);
});

test('dress shoes anchor tailoring without turning brown leather into a competing accent', () => {
  const shirt = piece('shirt', ['sky'], { style: 'classic' });
  const pants = piece('trousers', ['navy'], { style: 'classic' });
  for (const color of ['black', 'brown']) {
    const report = matchItems([shirt, pants, piece('loafers', [color], { style: 'classic' })]);
    assert.deepEqual(report.cautions, []);
    assert.ok(report.score >= 92, JSON.stringify(report));
    assert.notEqual(report.harmony, 'Complementary');
  }
  assert.ok(colourPair('sky', 'navy').score > colourPair('sky', 'grey').score);
});

test('an accent is different from two large competing blocks of saturated colour', () => {
  const top = piece('tshirt', ['blue']);
  const blocks = matchItems([top, piece('jeans', ['orange']), piece('sneakers', ['white'])]);
  const accent = matchItems([top, piece('jeans', ['white']), piece('sneakers', ['orange'])]);
  assert.ok(accent.score >= blocks.score + 8, JSON.stringify({ blocks, accent }));
  assert.ok(blocks.cautions.length);
  assert.ok(!accent.cautions.length);
});

test('print details are symmetric, including the third colour and print against print', () => {
  const a = piece('shirt', ['white', 'navy', 'red'], { pattern: 'striped' });
  const b = piece('skirt', ['black', 'yellow'], { pattern: 'dotted' });
  const tied = { ...b, colors: ['black', 'red'] };
  assert.ok(matchParts([a, tied]).colour > matchParts([a, b]).colour);
  assert.equal(matchParts([a, b]).colour, matchParts([b, a]).colour);
  const c = piece('sneakers', ['red']);
  assert.ok(matchItems([a, b, c]).highlights.some((h) => h.includes('echo')));
});

test('partners and swap tips respect a block on either garment', () => {
  const top = piece('shirt', ['white']);
  const blocked = piece('trousers', ['navy'], { neverPairWith: [top.id] });
  const pants = piece('joggers', ['red'], { style: 'sporty' });
  const items = [top, blocked, pants];
  assert.deepEqual(bestPartners(top, items).map(p => p.item.id), [pants.id]);
  assert.equal(bestSwap({ top: top.id, bottom: pants.id }, { bottom: [blocked.id] }, new Map(items.map(i => [i.id, i]))), null);
});

const rankingInput = (items: Item[]) => ({
  items, date: '2026-12-30', history: [], greedy: true, taste: initialTaste(),
  profile: testProfile,
  weather: { ...fallbackWeek()[today()], feels: 20, feelsMin: 18, feelsMax: 22, rain: 0, uv: 1 },
});

test('a pinned shirt finds a compatible partner beyond the old per-slot cutoff', () => {
  const top = piece('shirt', ['red']);
  const shoes = piece('loafers', ['black']);
  const others = Array.from({ length: 15 }, () => piece('trousers', ['yellow']));
  const good = piece('trousers', ['navy'], { lastWorn: '2026-12-27', createdAt: '2026-12-01' });
  const input = { ...rankingInput([top, shoes, ...others, good]), locks: { top: top.id } };
  const r = spin(input);
  assert.ok(r.ok);
  assert.equal(r.outfit.slots.bottom, good.id);
  assert.deepEqual(r.outfit.slots, spinSlots({ ...input, items: [...input.items].reverse() }));
  assert.ok(r.outfit.match!.score >= 90);
});

function spinSlots(input: Parameters<typeof spin>[0]) {
  const r = spin(input);
  assert.ok(r.ok);
  return r.outfit.slots;
}

test('rerolls change the core, retain locks and fall back gracefully in a tiny closet', () => {
  const top = piece('tshirt', ['white']);
  const pants = piece('jeans', ['denim']);
  const other = piece('jeans', ['black']);
  const shoes = piece('sneakers', ['white']);
  const input = { ...rankingInput([top, pants, shoes, other]), locks: { top: top.id } };
  const r = spin(input);
  assert.ok(r.ok);
  const next = spinSlots({ ...input, history: [r.outfit] });
  assert.equal(next.top, top.id);
  assert.notEqual(next.bottom, r.outfit.slots.bottom);
  assert.equal(spinSlots({ ...input, items: [top, pants, shoes], history: [r.outfit] }).bottom, pants.id);
});

test('repeatedly worn palettes break ties without learning from proposals or future outfits', () => {
  const top = piece('tshirt', ['white']);
  const a = piece('jeans', ['black'], { id: 'a' });
  const b = piece('jeans', ['charcoal'], { id: 'b' });
  const shoes = piece('sneakers', ['white']);
  const input = rankingInput([top, a, b, shoes]);
  const first = spin(input);
  assert.ok(first.ok);
  const other = first.outfit.slots.bottom === a.id ? b : a;
  const prior = ['2026-11-20', '2026-11-26', '2026-12-04'].map(date => ({
    ...first.outfit, date, slots: { ...first.outfit.slots, bottom: other.id },
  }));
  assert.deepEqual(spinSlots({ ...input, history: prior }), first.outfit.slots);
  const worn = prior.map(o => ({ ...o, state: 'worn' as const }));
  assert.equal(spinSlots({ ...input, history: worn }).bottom, other.id);
  assert.deepEqual(spinSlots({ ...input, history: worn.map(o => ({ ...o, date: '2027-01-01' })) }), first.outfit.slots);
});

test('hot, dry days favour lightweight footwear and omit heavy optional layers', () => {
  const shoes = piece('sneakers', ['white']);
  const input = rankingInput([piece('tshirt', ['white']), piece('jeans', ['denim']), shoes,
    piece('boots', ['black']), piece('coat', ['tan'])]);
  const result = spinSlots({ ...input, weather: { ...input.weather, feels: 34, feelsMin: 28, feelsMax: 36 } });
  assert.equal(result.shoes, shoes.id);
  assert.equal(result.layer, undefined);
});

test('office outfits take garment type into account even with identical style tags', () => {
  const office = [piece('shirt', ['sky']), piece('trousers', ['navy']), piece('loafers', ['brown'])];
  const input = rankingInput([...office, piece('tank', ['white']), piece('shorts', ['black']), piece('sandals', ['white'])]);
  const result = spinSlots({ ...input, profile: { ...input.profile, occasions: ['office'] } });
  assert.deepEqual(result, { top: office[0].id, bottom: office[1].id, shoes: office[2].id });
});
