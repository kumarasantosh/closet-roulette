import type { Band } from '../design/tokens';
import type { Occasion, Pattern, Slot, Style, Vibe } from './catalog';
import type { MatchReport } from './match';

export type Item = {
  referencePhoto?: 'shirt' | 'jeans' | 'sneakers' | 'leather' | 'tee' | 'graphic' | 'coat' | 'bomber' | 'sweatshirt' | 'greytee';
  favourite?: boolean;
  id: string;
  name: string;
  category: string; // catalog id
  colors: string[]; // colour family ids, dominant first
  pattern: Pattern;
  style: Style;
  warmth: number; // 1–5
  rainOk: boolean;
  /** Local photo URI (user-added). Demo items are drawn as art instead. */
  imageUri?: string;
  /** Original kept for reprocessing and the cut-out reveal. */
  originalImageUri?: string;
  cutoutImageUri?: string;
  /** Studio background and shadow, preserving the photographed product. */
  studioImageUri?: string;
  /** True only for a generated ecommerce photo, never a basic cut-out layout. */
  studioGenerated?: boolean;
  wearCount: number;
  lastWorn?: string; // yyyy-mm-dd
  laundryUntil?: string; // yyyy-mm-dd, exclusive
  archived?: boolean;
  neverPairWith: string[];
  createdAt: string;
  /** Raw model suggestions, kept separate from confirmed tags (§12). */
  suggested?: Record<string, unknown>;
  /** True when imageUri is a transparent cut-out (draw as a sticker, not a photo). */
  cutout?: boolean;
  /** Legacy image embedding from older imports; no longer produced. */
  embedding?: number[];
};

export type OutfitSlots = Partial<Record<Slot, string>>;

export type DayWeather = {
  date: string;
  tNow: number;
  tMin: number;
  tMax: number;
  feels: number; // weighted feels-like over the out-of-the-house window
  feelsMin: number;
  feelsMax: number;
  wind: number; // km/h max
  rain: number; // max precipitation probability %
  uv: number;
  code: number; // WMO weather code
  condition: 'clear' | 'cloudy' | 'rain' | 'snow' | 'thunder' | 'fog';
  isNight: boolean;
  /** Hour (local) when it gets noticeably colder or rain starts, for reason lines. */
  coldFromHour?: number;
  rainFromHour?: number;
  source: 'live' | 'cached' | 'fallback';
};

export type FeatureVec = number[];

export type Outfit = {
  id: string;
  date: string;
  slots: OutfitSlots;
  locks?: OutfitSlots;
  reason: string;
  notes: { slot: Slot; text: string }[];
  band: Band;
  weather?: DayWeather;
  state: 'proposed' | 'worn' | 'rejected';
  features: FeatureVec;
  /** How well the pieces go together, and why. Absent on outfits saved before the matcher. */
  match?: MatchReport;
  alternatives: Partial<Record<Slot, string[]>>;
  createdAt: string;
};

export type Profile = {
  spinDate?: string;
  spinsToday?: number;
  pinnedItem?: { id: string; date: string };
  /** Morning reminder on/off (§7). */
  notify?: boolean;
  /** Alternate app icon name, null for the default. */
  appIcon?: string | null;
  weeklyBonuses?: string[];
  /** Days on which all three daily missions were completed (yyyy-mm-dd). */
  sweeps?: string[];
  onboarded: boolean;
  name: string;
  vibes: Vibe[];
  thermalMu: number; // °C, >0 means runs cold (§10.6)
  thermalVar: number;
  occasions: Occasion[];
  spinHour: number;
  spinMinute: number;
  units: 'metric' | 'imperial';
  sound: boolean;
  haptics: boolean;
  lastSplashDate?: string;
  location?: { lat: number; lon: number; city?: string };
  streakFreezes: number;
  /** Days covered by a streak freeze or a "pause streak" (yyyy-mm-dd). */
  frozenDays?: string[];
  streakPaused?: boolean;
  /** Earned badge codes with the date they were unlocked. */
  badges?: Record<string, string>;
  tasteGameDone?: boolean;
  spins?: number;
  /** Dev builds only: show the FPS overlay. */
  devFps?: boolean;
  lastRecapWeek?: string;
};

export type Taste = {
  mean: number[];
  cov: number[][];
  n: number;
};
