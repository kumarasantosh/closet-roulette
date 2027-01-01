// A demo closet so the spin works before the user has photographed anything.
import { addDays, today, uid } from './dates';
import type { Item, Outfit } from './types';
import { CATEGORY, type Pattern, type Style } from './catalog';

type Seed = [name: string, category: string, colors: string[], pattern: Pattern, style: Style, warmth?: number, rainOk?: boolean];

const SEEDS: Seed[] = [
  ['White tee', 'tshirt', ['white'], 'plain', 'minimal'],
  ['Black tee', 'tshirt', ['black'], 'plain', 'street'],
  ['Breton stripe tee', 'tshirt', ['cream', 'navy'], 'striped', 'classic'],
  ['Oxford shirt', 'shirt', ['sky'], 'plain', 'classic'],
  ['Navy striped shirt', 'shirt', ['navy', 'white'], 'striped', 'preppy'],
  ['Flannel check shirt', 'shirt', ['red', 'black'], 'checked', 'street', 3],
  ['Mustard kurta', 'kurta', ['mustard'], 'plain', 'ethnic'],
  ['Grey crewneck', 'sweater', ['grey'], 'plain', 'minimal'],
  ['Olive hoodie', 'hoodie', ['olive'], 'plain', 'street'],
  ['Denim jacket', 'denim_jacket', ['denim'], 'plain', 'street', 3],
  ['Camel coat', 'coat', ['tan'], 'plain', 'classic', 5, true],
  ['Black blazer', 'blazer', ['black'], 'plain', 'formal'],
  ['Blue jeans', 'jeans', ['denim'], 'plain', 'street'],
  ['Black jeans', 'jeans', ['black'], 'plain', 'minimal'],
  ['Beige chinos', 'trousers', ['beige'], 'plain', 'classic'],
  ['Charcoal trousers', 'trousers', ['charcoal'], 'plain', 'formal'],
  ['Khaki shorts', 'shorts', ['khaki'], 'plain', 'sporty'],
  ['Pleated skirt', 'skirt', ['burgundy'], 'plain', 'preppy'],
  ['Floral midi dress', 'dress', ['pink', 'green'], 'floral', 'boho'],
  ['White sneakers', 'sneakers', ['white'], 'plain', 'minimal', 2, false],
  ['Black boots', 'boots', ['black'], 'plain', 'classic', 3, true],
  ['Brown loafers', 'loafers', ['brown'], 'plain', 'preppy', 2, false],
  ['Teal runners', 'sneakers', ['teal'], 'plain', 'sporty', 2, true],
  ['Tan sandals', 'sandals', ['tan'], 'plain', 'boho', 1, false],
  ['Wool scarf', 'scarf', ['rust'], 'checked', 'classic'],
  ['Sunglasses', 'sunglasses', ['black'], 'plain', 'minimal'],
];


const OLD = new Set(['Flannel check shirt', 'Pleated skirt', 'Wool scarf']);

export function demoCloset(): Item[] {
  return SEEDS.map(([name, category, colors, pattern, style, warmth, rainOk]) => ({
    id: uid(),
    name,
    category,
    colors,
    pattern,
    style,
    warmth: warmth ?? CATEGORY[category].warmth,
    rainOk: rainOk ?? true,
    wearCount: 0,
    neverPairWith: [],
    createdAt: addDays(today(), OLD.has(name) ? -75 : -21) + 'T09:00:00.000Z',
  }));
}

/** A few past worn days so the diary, streak and insights have something to show. */
export function demoHistory(items: Item[]): { outfits: Outfit[]; items: Item[] } {
  const by = (n: string) => items.find((i) => i.name === n)!.id;
  const looks: [string, string, string, string?][] = [
    ['White tee', 'Blue jeans', 'White sneakers', 'Denim jacket'],
    ['Oxford shirt', 'Beige chinos', 'Brown loafers'],
    ['Black tee', 'Black jeans', 'Black boots', 'Olive hoodie'],
    ['Navy striped shirt', 'Charcoal trousers', 'Brown loafers', 'Black blazer'],
    ['Breton stripe tee', 'Blue jeans', 'White sneakers'],
  ];
  const outfits: Outfit[] = [];
  const counts = new Map<string, { n: number; last: string }>();
  looks.forEach((l, k) => {
    const date = addDays(today(), -(k + 1));
    const slots = { top: by(l[0]), bottom: by(l[1]), shoes: by(l[2]), ...(l[3] ? { layer: by(l[3]) } : {}) };
    Object.values(slots).forEach((id) => {
      const c = counts.get(id) ?? { n: 0, last: date };
      counts.set(id, { n: c.n + 1, last: c.last > date ? c.last : date });
    });
    outfits.push({
      id: uid(), date, slots, reason: '', notes: [], band: (['mint', 'butter', 'rain', 'mint', 'butter'] as const)[k],
      state: 'worn', features: [0.8, 0.7, 1, 1, 0.8, 0.7, 0.8, 0, 0, 0.2],
      alternatives: {}, createdAt: date + 'T08:00:00.000Z',
    });
  });
  return {
    outfits,
    items: items.map((i) => {
      const c = counts.get(i.id);
      return c ? { ...i, wearCount: c.n, lastWorn: c.last } : i;
    }),
  };
}
