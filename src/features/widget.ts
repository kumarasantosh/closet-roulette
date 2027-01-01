// Keeps the home-screen widget in sync with today's pick (spec §4.12).
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { brand } from '../design/tokens';
import { COLOR } from '../domain/catalog';
import { visibleOutfits } from '../domain/outfit-actions';
import { DAY_SHORT, parseYmd, today, weekday } from '../domain/dates';
import { streakOf } from '../domain/engine';
import { toUnits } from '../domain/weather';
import { useStore } from '../store/store';

export type TodayWidgetProps = {
  /** e.g. "Sun 18" */
  day: string;
  temp: string;
  accent: string;
  headline: string;
  reason: string;
  pieces: { name: string; hex: string }[];
  streak: number;
  worn: boolean;
};

const ORDER = ['layer', 'top', 'one_piece', 'bottom', 'shoes', 'accessory'] as const;
let last = '';

// Only attempt widget operations if running on iOS with the native ExpoWidgets module installed
const hasWidgets = Platform.OS === 'ios' && !!requireOptionalNativeModule('ExpoWidgets');

export function widgetProps(): TodayWidgetProps {
  const s = useStore.getState();
  const t = today();
  const w = s.weather[t];
  const outfits = visibleOutfits(s.outfits, t);
  const o = outfits.filter((x) => x.date === t && x.state !== 'rejected').sort((a) => (a.state === 'worn' ? -1 : 1))[0];
  const byId = new Map(s.items.map((i) => [i.id, i]));
  const pieces = o
    ? ORDER.map((slot) => byId.get(o.slots[slot] ?? ''))
        .filter(Boolean)
        .map((i) => ({ name: i!.name, hex: COLOR[i!.colors[0]]?.hex ?? '#999999' }))
    : [];
  return {
    day: `${DAY_SHORT[weekday(t)]} ${parseYmd(t).getDate()}`,
    temp: w ? `${toUnits(w.tNow, s.profile.units)}°` : '–°',
    accent: brand.yellow,
    headline: o ? "Today's pick" : 'Unlock my outfit',
    reason: o?.reason || 'Open the app to unlock today’s outfit.',
    pieces,
    streak: streakOf(outfits, t, s.profile.frozenDays),
    worn: o?.state === 'worn',
  };
}

/** Push the latest snapshot to the widget; cheap no-op when nothing changed or widgets unavailable. */
export function syncWidget() {
  if (!hasWidgets) return;
  const props = widgetProps();
  const key = JSON.stringify(props);
  if (key === last) return;
  last = key;
  try {
    // The native widget extension is optional and must be loaded only on iOS.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Today = require('../../widgets/TodayWidget').default;
    Today.updateSnapshot(props);
  } catch (e) {
    if (__DEV__) console.warn('[widget] sync failed', e);
  }
}

/** Subscribe once at startup. */
export function startWidgetSync() {
  if (!hasWidgets) return () => {};
  syncWidget();
  return useStore.subscribe((s, prev) => {
    if (s.outfits !== prev.outfits || s.weather !== prev.weather || s.items !== prev.items || s.profile.units !== prev.profile.units) syncWidget();
  });
}
