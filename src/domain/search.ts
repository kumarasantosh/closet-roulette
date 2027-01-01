// Rule-based closet search (§9.7, without the server's semantic half): a lexicon
// of colours, categories, patterns and styles with synonyms (incl. Hinglish).
import { CATEGORY, COLOR } from './catalog';
import type { Item } from './types';

const SYNONYMS: Record<string, string> = {
  jumper: 'sweater', pullover: 'sweater', knit: 'sweater', sweatshirt: 'hoodie',
  pants: 'trousers', chinos: 'trousers', slacks: 'trousers', denim: 'jeans',
  tee: 'tshirt', 't-shirt': 'tshirt', top: 'tshirt', kurti: 'kurta',
  trainers: 'sneakers', kicks: 'sneakers', runners: 'sneakers', chappal: 'sandals',
  joota: 'shoes', juti: 'loafers', stripes: 'striped', stripy: 'striped', check: 'checked',
  plaid: 'checked', checks: 'checked', polka: 'dotted', dots: 'dotted', flowers: 'floral',
  jacket: 'jacket', blazer: 'blazer', coat: 'coat', grey: 'grey', gray: 'grey', maroon: 'burgundy',
  neela: 'blue', kala: 'black', safed: 'white', laal: 'red', hara: 'green', peela: 'yellow',
};

export function searchItems(items: Item[], q: string): Item[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).map((w) => SYNONYMS[w] ?? w);
  if (!words.length) return items;
  const scored = items
    .map((it) => {
      const cat = CATEGORY[it.category];
      const hay = [
        it.name.toLowerCase(), it.category, cat?.label.toLowerCase() ?? '', cat?.slot ?? '',
        it.pattern, it.style, ...it.colors, ...it.colors.map((c) => COLOR[c]?.label.toLowerCase() ?? ''),
      ].join(' ');
      let score = 0;
      for (const w of words) {
        if (it.colors[0] === w || it.category === w || it.pattern === w || it.style === w) score += 2;
        else if (hay.includes(w)) score += 1;
        else return { it, score: -1 };
      }
      return { it, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.map((x) => x.it);
}
