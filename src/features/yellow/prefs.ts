// Shared choices for the setup step and Preferences.
/** thermalMu in °C: positive means the user runs cold (§10.6). */
export const THERMAL = [
  { label: 'I run cold', mu: 2 },
  { label: 'Just right', mu: 0 },
  { label: 'I run hot', mu: -2 },
] as const;
export const TIMES = [[6, 30], [7, 0], [7, 30], [8, 0], [8, 30], [9, 0]] as const;
export const clock = (h: number, m: number) => `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
export const thermalStep = (mu: number) => (mu > 1 ? 2 : mu < -1 ? -2 : 0);
