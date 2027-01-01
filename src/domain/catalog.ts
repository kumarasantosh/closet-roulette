// Garment catalogue: slots, layer roles, warmth priors and clo values (spec §10.2).

export type Slot = 'top' | 'bottom' | 'one_piece' | 'layer' | 'shoes' | 'accessory';
export type LayerRole = 'base' | 'mid' | 'outer' | null;
export type GarmentKind =
  | 'tee' | 'tank' | 'shirt' | 'kurta' | 'sweater' | 'hoodie' | 'cardigan'
  | 'blazer' | 'jacket' | 'coat' | 'trousers' | 'jeans' | 'shorts' | 'skirt' | 'joggers'
  | 'dress' | 'jumpsuit' | 'sneakers' | 'shoes' | 'boots' | 'sandals' | 'heels'
  | 'cap' | 'scarf' | 'sunglasses' | 'bag';

export type Category = {
  id: string;
  label: string;
  slot: Slot;
  layer: LayerRole;
  warmth: number; // prior 1–5
  clo: number;
  art: GarmentKind;
  /** Tops that can also be worn as a mid layer over a base top. */
  canLayer?: boolean;
  /** Excluded below this feels-like temp (°C). */
  minTemp?: number;
  /** Excluded above this feels-like temp (°C). */
  maxTemp?: number;
  closedShoe?: boolean;
};

export const CATEGORIES: Category[] = [
  { id: 'tank', label: 'Tank top', slot: 'top', layer: 'base', warmth: 1, clo: 0.06, art: 'tank', minTemp: 12 },
  { id: 'tshirt', label: 'T-shirt', slot: 'top', layer: 'base', warmth: 1, clo: 0.09, art: 'tee' },
  { id: 'polo', label: 'Polo', slot: 'top', layer: 'base', warmth: 1, clo: 0.09, art: 'tee' },
  { id: 'shirt', label: 'Shirt', slot: 'top', layer: 'base', warmth: 2, clo: 0.2, art: 'shirt' },
  { id: 'blouse', label: 'Blouse', slot: 'top', layer: 'base', warmth: 2, clo: 0.2, art: 'shirt' },
  { id: 'kurta', label: 'Kurta', slot: 'top', layer: 'base', warmth: 2, clo: 0.2, art: 'kurta' },
  { id: 'sweater', label: 'Sweater', slot: 'top', layer: 'mid', warmth: 4, clo: 0.35, art: 'sweater', canLayer: true, maxTemp: 24 },
  { id: 'hoodie', label: 'Hoodie', slot: 'top', layer: 'mid', warmth: 4, clo: 0.35, art: 'hoodie', canLayer: true, maxTemp: 25 },
  { id: 'cardigan', label: 'Cardigan', slot: 'layer', layer: 'mid', warmth: 3, clo: 0.3, art: 'cardigan', maxTemp: 25 },
  { id: 'blazer', label: 'Blazer', slot: 'layer', layer: 'outer', warmth: 3, clo: 0.3, art: 'blazer', maxTemp: 26 },
  { id: 'jacket', label: 'Light jacket', slot: 'layer', layer: 'outer', warmth: 3, clo: 0.3, art: 'jacket', maxTemp: 25 },
  { id: 'denim_jacket', label: 'Denim jacket', slot: 'layer', layer: 'outer', warmth: 3, clo: 0.3, art: 'jacket', maxTemp: 25 },
  { id: 'coat', label: 'Coat', slot: 'layer', layer: 'outer', warmth: 5, clo: 0.6, art: 'coat', maxTemp: 22 },
  { id: 'puffer', label: 'Puffer', slot: 'layer', layer: 'outer', warmth: 5, clo: 0.6, art: 'coat', maxTemp: 18 },
  { id: 'trousers', label: 'Trousers', slot: 'bottom', layer: null, warmth: 3, clo: 0.25, art: 'trousers' },
  { id: 'jeans', label: 'Jeans', slot: 'bottom', layer: null, warmth: 3, clo: 0.25, art: 'jeans' },
  { id: 'joggers', label: 'Joggers', slot: 'bottom', layer: null, warmth: 3, clo: 0.25, art: 'joggers' },
  { id: 'shorts', label: 'Shorts', slot: 'bottom', layer: null, warmth: 1, clo: 0.06, art: 'shorts', minTemp: 12 },
  { id: 'skirt', label: 'Skirt', slot: 'bottom', layer: null, warmth: 1, clo: 0.06, art: 'skirt', minTemp: 8 },
  { id: 'dress', label: 'Dress', slot: 'one_piece', layer: null, warmth: 2, clo: 0.25, art: 'dress', minTemp: 6 },
  { id: 'jumpsuit', label: 'Jumpsuit', slot: 'one_piece', layer: null, warmth: 2, clo: 0.3, art: 'jumpsuit' },
  { id: 'sneakers', label: 'Sneakers', slot: 'shoes', layer: null, warmth: 2, clo: 0.04, art: 'sneakers', closedShoe: true },
  { id: 'shoes', label: 'Shoes', slot: 'shoes', layer: null, warmth: 2, clo: 0.04, art: 'shoes', closedShoe: true },
  { id: 'loafers', label: 'Loafers', slot: 'shoes', layer: null, warmth: 2, clo: 0.04, art: 'shoes', closedShoe: true },
  { id: 'boots', label: 'Boots', slot: 'shoes', layer: null, warmth: 3, clo: 0.08, art: 'boots', closedShoe: true },
  { id: 'sandals', label: 'Sandals', slot: 'shoes', layer: null, warmth: 1, clo: 0.02, art: 'sandals', minTemp: 14 },
  { id: 'heels', label: 'Heels', slot: 'shoes', layer: null, warmth: 1, clo: 0.02, art: 'heels' },
  { id: 'cap', label: 'Cap', slot: 'accessory', layer: null, warmth: 1, clo: 0.01, art: 'cap' },
  { id: 'scarf', label: 'Scarf', slot: 'accessory', layer: null, warmth: 3, clo: 0.1, art: 'scarf', maxTemp: 14 },
  { id: 'sunglasses', label: 'Sunglasses', slot: 'accessory', layer: null, warmth: 1, clo: 0, art: 'sunglasses' },
  { id: 'bag', label: 'Bag', slot: 'accessory', layer: null, warmth: 1, clo: 0, art: 'bag' },
];

export const CATEGORY = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<string, Category>;

export type ColorFamily = {
  id: string;
  label: string;
  hex: string;
  neutral: boolean;
  /** Hue in degrees (LCH-ish) for harmony scoring. */
  hue: number;
  lightness: number;
};

export const COLORS: ColorFamily[] = [
  { id: 'black', label: 'Black', hex: '#1B1B1B', neutral: true, hue: 0, lightness: 8 },
  { id: 'white', label: 'White', hex: '#F7F6F2', neutral: true, hue: 0, lightness: 97 },
  { id: 'grey', label: 'Grey', hex: '#9A9A98', neutral: true, hue: 0, lightness: 62 },
  { id: 'charcoal', label: 'Charcoal', hex: '#44464A', neutral: true, hue: 0, lightness: 30 },
  { id: 'navy', label: 'Navy', hex: '#22304F', neutral: true, hue: 250, lightness: 20 },
  { id: 'beige', label: 'Beige', hex: '#D9C7A7', neutral: true, hue: 70, lightness: 80 },
  { id: 'cream', label: 'Cream', hex: '#EFE6CF', neutral: true, hue: 80, lightness: 91 },
  { id: 'tan', label: 'Tan', hex: '#B98B5E', neutral: true, hue: 60, lightness: 61 },
  { id: 'khaki', label: 'Khaki', hex: '#A79C72', neutral: true, hue: 85, lightness: 63 },
  { id: 'denim', label: 'Denim', hex: '#4F6E95', neutral: true, hue: 245, lightness: 45 },
  { id: 'brown', label: 'Brown', hex: '#6B4A32', neutral: false, hue: 55, lightness: 35 },
  { id: 'red', label: 'Red', hex: '#C8352C', neutral: false, hue: 30, lightness: 46 },
  { id: 'burgundy', label: 'Burgundy', hex: '#6E1F2D', neutral: false, hue: 10, lightness: 25 },
  { id: 'pink', label: 'Pink', hex: '#EBA2BA', neutral: false, hue: 355, lightness: 74 },
  { id: 'orange', label: 'Orange', hex: '#E6782F', neutral: false, hue: 55, lightness: 63 },
  { id: 'mustard', label: 'Mustard', hex: '#D6A42A', neutral: false, hue: 85, lightness: 70 },
  { id: 'yellow', label: 'Yellow', hex: '#F1D547', neutral: false, hue: 95, lightness: 85 },
  { id: 'olive', label: 'Olive', hex: '#6B6F35', neutral: false, hue: 110, lightness: 44 },
  { id: 'green', label: 'Green', hex: '#3E8A57', neutral: false, hue: 150, lightness: 50 },
  { id: 'teal', label: 'Teal', hex: '#2D7C80', neutral: false, hue: 200, lightness: 47 },
  { id: 'sky', label: 'Sky blue', hex: '#8CB8E0', neutral: false, hue: 240, lightness: 72 },
  { id: 'blue', label: 'Blue', hex: '#2F5DB8', neutral: false, hue: 265, lightness: 42 },
  { id: 'purple', label: 'Purple', hex: '#6D4A9C', neutral: false, hue: 300, lightness: 38 },
  { id: 'lavender', label: 'Lavender', hex: '#BCA9DE', neutral: false, hue: 300, lightness: 72 },
  { id: 'rust', label: 'Rust', hex: '#A2512A', neutral: false, hue: 45, lightness: 44 },
];

export const COLOR = Object.fromEntries(COLORS.map((c) => [c.id, c])) as Record<string, ColorFamily>;

export const PATTERNS = ['plain', 'striped', 'checked', 'dotted', 'floral', 'graphic'] as const;
export type Pattern = (typeof PATTERNS)[number];
export const BOLD_PATTERNS: Pattern[] = ['checked', 'floral', 'graphic'];

export const STYLES = ['minimal', 'street', 'classic', 'sporty', 'ethnic', 'boho', 'preppy', 'formal'] as const;
export type Style = (typeof STYLES)[number];

export const VIBES = ['Minimal', 'Street', 'Classic', 'Sporty', 'Ethnic', 'Boho', 'Preppy', 'Mixed'] as const;
export type Vibe = (typeof VIBES)[number];

export const OCCASIONS = ['office', 'campus', 'gym', 'wfh', 'date', 'party', 'errands', 'formal'] as const;
export type Occasion = (typeof OCCASIONS)[number];
export const OCCASION_LABEL: Record<Occasion, string> = {
  office: 'Office', campus: 'Campus', gym: 'Gym', wfh: 'WFH', date: 'Date night',
  party: 'Party', errands: 'Errands', formal: 'Formal do',
};
/** Default weekdays per occasion (0 = Mon … 6 = Sun) when picked in onboarding. */
export const OCCASION_DAYS: Record<Occasion, number[]> = {
  office: [0, 1, 2, 3, 4], campus: [0, 1, 2, 3, 4], gym: [0, 2, 4], wfh: [0, 1, 2, 3, 4],
  date: [5], party: [5], errands: [6], formal: [],
};

/** How well a garment style suits an occasion (0–1). Stands in for SigLIP occasion scores. */
export const OCCASION_STYLE_FIT: Record<Occasion, Partial<Record<Style, number>>> = {
  office: { classic: 1, formal: 0.9, minimal: 0.85, preppy: 0.85, ethnic: 0.7, boho: 0.4, street: 0.3, sporty: 0.15 },
  formal: { formal: 1, classic: 0.9, ethnic: 0.8, preppy: 0.6, minimal: 0.6, boho: 0.2, street: 0.1, sporty: 0 },
  campus: { street: 1, minimal: 0.9, sporty: 0.8, preppy: 0.85, boho: 0.8, classic: 0.7, ethnic: 0.6, formal: 0.3 },
  gym: { sporty: 1, street: 0.5, minimal: 0.4, classic: 0.1, preppy: 0.1, boho: 0.1, ethnic: 0, formal: 0 },
  wfh: { minimal: 1, sporty: 0.9, street: 0.9, boho: 0.85, classic: 0.7, preppy: 0.7, ethnic: 0.8, formal: 0.3 },
  date: { classic: 0.9, minimal: 0.9, boho: 0.85, street: 0.75, preppy: 0.8, ethnic: 0.8, formal: 0.7, sporty: 0.2 },
  party: { street: 0.9, boho: 0.9, ethnic: 0.85, classic: 0.75, minimal: 0.7, formal: 0.7, preppy: 0.6, sporty: 0.1 },
  errands: { minimal: 0.9, sporty: 0.9, street: 0.9, boho: 0.8, classic: 0.7, preppy: 0.7, ethnic: 0.7, formal: 0.2 },
};

export const VIBE_STYLES: Record<Vibe, Style[]> = {
  Minimal: ['minimal', 'classic'],
  Street: ['street', 'sporty'],
  Classic: ['classic', 'formal', 'preppy'],
  Sporty: ['sporty', 'street'],
  Ethnic: ['ethnic', 'boho'],
  Boho: ['boho', 'ethnic'],
  Preppy: ['preppy', 'classic'],
  Mixed: [...STYLES],
};
