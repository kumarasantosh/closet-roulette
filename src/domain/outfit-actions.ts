import { CATEGORY } from './catalog';
import { ymd } from './dates';
import type { Item, Outfit, OutfitSlots } from './types';

export function available(item: Item, date: string) {
  return !item.archived && (!item.laundryUntil || item.laundryUntil <= date);
}
export function validSlots(slots: OutfitSlots, items: Item[] | ReadonlyMap<string, Item>, date: string) {
  const find = (id?: string) => id ? Array.isArray(items) ? items.find((i) => i.id === id) : items.get(id) : undefined;
  const ids = Object.values(slots).filter(Boolean) as string[];
  if (new Set(ids).size !== ids.length) return false;
  if (slots.one_piece && (slots.top || slots.bottom)) return false;
  for (const [slot, id] of Object.entries(slots)) {
    if (!id) continue;
    const item = find(id);
    if (!item || !available(item, date)) return false;
    const cat = CATEGORY[item.category];
    if (!cat || (cat.slot !== slot && !(slot === 'layer' && cat.canLayer))) return false;
    if (item.neverPairWith.some((blocked) => ids.includes(blocked))) return false;
  }
  const top = find(slots.top);
  const layer = find(slots.layer);
  return !(top && layer && CATEGORY[layer.category]?.layer === 'mid' && CATEGORY[top.category]?.layer !== 'base');
}
export function canWear(outfit: Outfit | undefined, outfits: Outfit[], items: Item[], date: string): outfit is Outfit {
  return !!outfit && outfit.state === 'proposed' && outfit.date === date &&
    !outfits.some((o) => o.date === date && o.state === 'worn') &&
    !!outfit.slots.shoes && !!(outfit.slots.one_piece || (outfit.slots.top && outfit.slots.bottom)) &&
    validSlots(outfit.slots, items, date);
}

/**
 * Looks are a surprise until their day: a future day can't be spun or seen, and
 * a look proposed ahead of its day (before this rule) is hidden until revealed.
 */
export function canRevealDay(date: string, today: string) {
  return date <= today;
}
export function revealedLook(outfit: Outfit, today: string) {
  if (!canRevealDay(outfit.date, today)) return false;
  if (outfit.state !== 'proposed') return true;
  return ymd(new Date(outfit.createdAt)) >= outfit.date;
}

/** Apply the local-day boundary to stored records, including older versions' advance plans. */
export function visibleOutfits(outfits: Outfit[], today: string) {
  return outfits.filter((outfit) => revealedLook(outfit, today));
}
