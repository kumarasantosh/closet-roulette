import { ymd } from './dates';
import { visibleOutfits } from './outfit-actions';
import type { Item, Outfit, Profile, Taste } from './types';

/** Portable records; local photo URIs are references, not embedded photo backups. */
export function wardrobeExport(state: { profile: Profile; items: Item[]; outfits: Outfit[]; taste: Taste }, exportedAt = new Date().toISOString()) {
  const profile: Profile & Record<string, unknown> = { ...state.profile };
  // Older installs may still hold tagging-server credentials; never export them.
  delete profile.serverToken;
  delete profile.serverUrl;
  delete profile.location;
  return { schemaVersion: 1, exportedAt, profile, items: state.items, outfits: visibleOutfits(state.outfits, ymd(new Date(exportedAt))), taste: state.taste };
}
