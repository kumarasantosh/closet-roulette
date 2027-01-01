import { daysBetween, today } from './dates';
import type { Item, Outfit } from './types';

export function wearReward(outfit: Outfit, history: Outfit[], items: Item[]) {
  const previous = history.filter((o) => o.state === 'worn' && o.date < outfit.date);
  const yesterday = previous.some((o) => daysBetween(o.date, outfit.date) === 1);
  const ids = Object.values(outfit.slots);
  const bounty = ids.some((id) => {
    const item = items.find((i) => i.id === id);
    const last = previous.filter((o) => Object.values(o.slots).includes(id)).map((o) => o.date).sort().at(-1);
    return item && daysBetween(last ?? item.createdAt.slice(0, 10), outfit.date) >= 60;
  });
  // A look the matcher rates 90 or more earns a little extra on top.
  const match = (outfit.match?.score ?? 0) >= 90 ? 10 : 0;
  const plus = match ? ' · match +10' : '';
  if (bounty) return { chips: 50 + match, label: `Bounty +50${plus}`, bounty: true };
  if (previous.length && !yesterday) return { chips: 30 + match, label: `Comeback +30${plus}`, bounty: false };
  const repeated = previous.some((o) => o.slots.top === outfit.slots.top && o.slots.bottom === outfit.slots.bottom && o.slots.one_piece === outfit.slots.one_piece);
  return repeated ? { chips: 15 + match, label: `+15${plus}`, bounty: false } : { chips: 20 + match, label: `New pair +20${plus}`, bounty: false };
}

export function chipsEarned(history: Outfit[], items: Item[]) {
  return history.filter((o) => o.state === 'worn').reduce((sum, o) => sum + wearReward(o, history, items).chips, 0);
}

export function dailySpins(profile: { spinDate?: string; spinsToday?: number }) {
  return profile.spinDate === today() ? profile.spinsToday ?? 0 : 0;
}
