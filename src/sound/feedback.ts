// Sound + haptic pairs (spec §6.2). Call these from JS only (never per frame).
import * as Haptics from 'expo-haptics';
import { play, type SfxName } from './sfx';

let hapticsOn = true;
export function setHapticsEnabled(on: boolean) {
  hapticsOn = on;
}

type Haptic = 'selection' | 'light' | 'medium' | 'heavy' | 'rigid' | 'success' | 'warning' | 'none';

export function haptic(kind: Haptic) {
  if (!hapticsOn || kind === 'none') return;
  switch (kind) {
    case 'selection':
      Haptics.selectionAsync().catch(() => {});
      break;
    case 'light':
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      break;
    case 'medium':
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      break;
    case 'heavy':
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      break;
    case 'rigid':
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
      break;
    case 'success':
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      break;
    case 'warning':
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      break;
  }
}

const map: Record<string, [SfxName | null, Haptic]> = {
  chip: ['tap', 'selection'],
  toggle: ['switch', 'selection'],
  button: ['button', 'light'],
  pop: ['pop', 'medium'],
  sheet: ['swish', 'none'],
  swish: ['swish', 'none'],
  lever: ['lever', 'heavy'],
  tick: ['tick', 'selection'],
  land: ['land', 'heavy'],
  success: ['success', 'success'],
  stamp: ['stamp', 'heavy'],
  confetti: ['confetti', 'none'],
  negative: ['negative', 'warning'],
  hanger: ['hanger', 'light'],
  shutter: ['shutter', 'medium'],
  flip: ['flip', 'light'],
  peel: ['peel', 'none'],
};

export type Cue = keyof typeof map;

export function cue(name: Cue, opts?: { rate?: number }) {
  const [s, h] = map[name];
  if (s) play(s, opts);
  haptic(h);
}
