import { addDays, today, uid } from '../../domain/dates';
import type { Item } from '../../domain/types';

export function starterDeck(): Item[] {
  return [
    { name: 'Rust bomber jacket', category: 'jacket', colors: ['rust'], referencePhoto: 'bomber', warmth: 3 },
    { name: 'Printed shirt', category: 'shirt', colors: ['navy'], referencePhoto: 'shirt', warmth: 2 },
    { name: 'White crew tee', category: 'tshirt', colors: ['white'], referencePhoto: 'tee', warmth: 1 },
    { name: 'Black jeans', category: 'jeans', colors: ['black'], referencePhoto: 'jeans', warmth: 3 },
    { name: 'Tan sneakers', category: 'sneakers', colors: ['tan'], referencePhoto: 'sneakers', warmth: 2 },
  ].map((piece) => ({ ...piece, id: uid(), referencePhoto: piece.referencePhoto as Item['referencePhoto'], pattern: 'plain', style: 'minimal', rainOk: true, wearCount: 0, neverPairWith: [], createdAt: addDays(today(), -1) + 'T09:00:00.000Z' }));
}
