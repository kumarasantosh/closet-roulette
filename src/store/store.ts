// App state: zustand + MMKV persistence (spec §13). Optimistic and offline-first.
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { DayWeather, Item, Outfit, Profile, Taste } from '../domain/types';
import { canWear, revealedLook } from '../domain/outfit-actions';
import { initialTaste, learnFromOutfit, updateThermal } from '../domain/engine';
import { addDays, today } from '../domain/dates';
import { demoCloset, demoHistory } from '../domain/demo';
import { earnedBadges, reconcileStreak } from '../domain/habit';
let mmkv: { getString: (k: string) => string | undefined; set: (k: string, v: string) => void; remove: (k: string) => void } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createMMKV } = require('react-native-mmkv');
  mmkv = createMMKV({ id: 'closet-roulette' });
} catch (e) {
  if (__DEV__) console.warn('[store] MMKV error:', String(e));
  // NitroModules is unavailable (e.g. running in Expo Go, Web, or development build not yet rebuilt)
  if (__DEV__) {
    console.warn('[store] MMKV unavailable; saving to a file in the documents folder instead.');
  }
}

const memoryStore = new Map<string, string>();

// Durable fallback when MMKV can't load (e.g. Nitro not registering on this SDK):
// one JSON file per key in the app's documents folder. Synchronous, like MMKV.
type FileStore = { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void };
let fileStore: FileStore | null = null;
if (!mmkv) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File, Directory, Paths } = require('expo-file-system');
    const dir = new Directory(Paths.document, 'store');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const fileFor = (k: string) => new File(dir, `${k.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
    fileStore = {
      get: (k) => {
        const f = fileFor(k);
        return f.exists ? f.textSync() : null;
      },
      set: (k, v) => {
        const f = fileFor(k);
        if (!f.exists) f.create();
        f.writeSync(v);
      },
      remove: (k) => {
        const f = fileFor(k);
        if (f.exists) f.delete();
      },
    };
  } catch (e) {
    if (__DEV__) console.warn('[store] file storage unavailable:', String(e));
  }
}

const storage: StateStorage = {
  getItem: (k) => {
    if (mmkv) {
      try {
        return mmkv.getString(k) ?? null;
      } catch {}
    }
    if (fileStore) {
      try {
        return fileStore.get(k);
      } catch {}
    }
    if (typeof localStorage !== 'undefined') {
      try {
        return localStorage.getItem(k);
      } catch {}
    }
    return memoryStore.get(k) ?? null;
  },
  setItem: (k, v) => {
    if (mmkv) {
      try {
        mmkv.set(k, v);
        return;
      } catch {}
    }
    if (fileStore) {
      try {
        fileStore.set(k, v);
        return;
      } catch {}
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(k, v);
        return;
      } catch {}
    }
    memoryStore.set(k, v);
  },
  removeItem: (k) => {
    if (mmkv) {
      try {
        mmkv.remove(k);
        return;
      } catch {}
    }
    if (fileStore) {
      try {
        fileStore.remove(k);
        return;
      } catch {}
    }
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(k);
        return;
      } catch {}
    }
    memoryStore.delete(k);
  },
};

export const defaultProfile: Profile = {
  onboarded: false,
  name: '',
  vibes: [],
  thermalMu: 0,
  thermalVar: 4,
  occasions: [],
  spinHour: 7,
  spinMinute: 30,
  units: 'metric',
  sound: true,
  haptics: true,
  streakFreezes: 0,
};

type State = {
  profile: Profile;
  items: Item[];
  outfits: Outfit[]; // one per date at most (latest proposal or worn)
  taste: Taste;
  weather: Record<string, DayWeather>;
  weatherFetchedAt?: number;
  lastSpinDate?: string; // the date the full (first-of-day) spin played

  setProfile: (p: Partial<Profile>) => void;
  addItems: (items: Item[]) => void;
  updateItem: (id: string, patch: Partial<Item>) => void;
  removeItem: (id: string) => void;
  setWeather: (w: Record<string, DayWeather>) => void;
  saveOutfit: (o: Outfit) => void;
  /** Returns the badge codes newly unlocked by this wear. */
  wearOutfit: (id: string) => string[];
  countSpin: () => void;
  reconcile: () => void;
  learnTaste: (features: number[], liked: boolean) => void;
  rejectOutfit: (id: string, kind: 'too_cold' | 'too_warm' | 'mood' | 'occasion' | 'dirty', itemId?: string) => void;
  learnSwap: (o: Outfit) => void;
  markFullSpin: (date: string) => void;
  resetAll: () => void;
  loadDemo: () => void;
};

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      profile: defaultProfile,
      items: [],
      outfits: [],
      taste: initialTaste(),
      weather: {},

      setProfile: (p) => set({ profile: { ...get().profile, ...p } }),
      addItems: (items) => set({ items: [...items, ...get().items] }),
      updateItem: (id, patch) => set({ items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
      removeItem: (id) =>
        set({
          items: get().items.filter((i) => i.id !== id),
          outfits: get().outfits.map((o) =>
            o.state === 'proposed' && Object.values(o.slots).includes(id) ? { ...o, state: 'rejected' as const } : o,
          ),
        }),
      setWeather: (w) => set({ weather: { ...get().weather, ...w }, weatherFetchedAt: Date.now() }),
      saveOutfit: (o) => {
        if (!revealedLook(o, today())) return;
        const outfits = get().outfits;
        if (outfits.some((x) => x.date === o.date && x.state === 'worn')) return;
        set({ outfits: [...outfits.filter((x) => x.date !== o.date), o] });
      },
      wearOutfit: (id) => {
        const s = get();
        const o = s.outfits.find((x) => x.id === id);
        if (!canWear(o, s.outfits, s.items, today())) return [];
        const ids = new Set(Object.values(o.slots));
        const th = updateThermal(s.profile.thermalMu, s.profile.thermalVar, 'comfortable');
        set({
          outfits: s.outfits.filter((x) => x.date !== o.date || x.id === id).map((x) => (x.id === id ? { ...x, state: 'worn' as const } : x)),
          items: s.items.map((i) =>
            ids.has(i.id)
              ? { ...i, wearCount: i.wearCount + 1, lastWorn: !i.lastWorn || i.lastWorn < o.date ? o.date : i.lastWorn }
              : i,
          ),
          taste: learnFromOutfit(s.taste, o.features, 'worn'),
          profile: { ...s.profile, thermalMu: th.mu, thermalVar: th.variance },
        });
        // Badges: compare against what was already earned.
        const st = get();
        const had = st.profile.badges ?? {};
        const now = earnedBadges(st.outfits, st.items, st.profile.spins ?? 0, today(), st.profile.frozenDays);
        const fresh = now.filter((c) => !had[c]);
        if (fresh.length) {
          const badges = { ...had };
          fresh.forEach((c) => (badges[c] = today()));
          set({ profile: { ...st.profile, badges } });
        }
        get().reconcile();
        return fresh;
      },
      countSpin: () => set((s) => ({ profile: { ...s.profile, spins: (s.profile.spins ?? 0) + 1, spinDate: today(), spinsToday: (s.profile.spinDate === today() ? s.profile.spinsToday ?? 0 : 0) + 1 } })),
      reconcile: () => {
        const s = get();
        const patch = reconcileStreak(s.profile, s.outfits, today());
        let profile = patch ? { ...s.profile, ...patch } : s.profile;
        // Award anything the history already earns (silently; the toast is for live wears).
        const had = profile.badges ?? {};
        const now = earnedBadges(s.outfits, s.items, profile.spins ?? 0, today(), profile.frozenDays);
        const fresh = now.filter((c) => !had[c]);
        if (fresh.length) {
          const badges = { ...had };
          fresh.forEach((c) => (badges[c] = today()));
          profile = { ...profile, badges };
        }
        if (profile !== s.profile) set({ profile });
      },
      learnTaste: (features, liked) => set({ taste: learnFromOutfit(get().taste, features, liked ? 'worn' : 'mood') }),
      rejectOutfit: (id, kind, itemId) => {
        const s = get();
        const o = s.outfits.find((x) => x.id === id);
        if (!o || o.state !== 'proposed') return;
        const patch: Partial<State> = {
          outfits: s.outfits.map((x) => (x.id === id ? { ...x, state: 'rejected' as const } : x)),
        };
        if (kind === 'too_cold' || kind === 'too_warm') {
          const th = updateThermal(s.profile.thermalMu, s.profile.thermalVar, kind);
          patch.profile = { ...s.profile, thermalMu: th.mu, thermalVar: th.variance };
        } else if (kind === 'mood' || kind === 'occasion') {
          patch.taste = learnFromOutfit(s.taste, o.features, 'mood');
        } else if (kind === 'dirty' && itemId) {
          patch.items = s.items.map((i) => (i.id === itemId ? { ...i, laundryUntil: addDays(today(), 2) } : i));
        }
        set(patch);
      },
      learnSwap: (o) => set({ taste: learnFromOutfit(get().taste, o.features, 'swap_kept') }),
      markFullSpin: (date) => set({ lastSpinDate: date }),
      loadDemo: () => {
        const { items, outfits } = demoHistory(demoCloset());
        set({ items: [...items, ...get().items], outfits: [...outfits, ...get().outfits] });
      },
      resetAll: () =>
        set({ profile: defaultProfile, items: [], outfits: [], taste: initialTaste(), weather: {}, weatherFetchedAt: undefined, lastSpinDate: undefined }),
    }),
    {
      name: 'closet-roulette-v1',
      storage: createJSONStorage(() => storage),
      version: 1,
    },
  ),
);

export function itemMap(items: Item[]) {
  return new Map(items.map((i) => [i.id, i]));
}
