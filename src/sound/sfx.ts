import tapAsset from '../../assets/sfx/tap.wav';
import buttonAsset from '../../assets/sfx/button.wav';
import popAsset from '../../assets/sfx/pop.wav';
import swishAsset from '../../assets/sfx/swish.wav';
import tickAsset from '../../assets/sfx/tick.wav';
import leverAsset from '../../assets/sfx/lever.wav';
import landAsset from '../../assets/sfx/land.wav';
import successAsset from '../../assets/sfx/success.wav';
import stampAsset from '../../assets/sfx/stamp.wav';
import confettiAsset from '../../assets/sfx/confetti.wav';
import negativeAsset from '../../assets/sfx/negative.wav';
import hangerAsset from '../../assets/sfx/hanger.wav';
import shutterAsset from '../../assets/sfx/shutter.wav';
import flipAsset from '../../assets/sfx/flip.wav';
import peelAsset from '../../assets/sfx/peel.wav';
import switchAsset from '../../assets/sfx/switch.wav';
// Preloaded UI sounds (spec §6). Every sound is paired with a haptic in feedback.ts.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const sources = {
  tap: tapAsset,
  button: buttonAsset,
  pop: popAsset,
  swish: swishAsset,
  tick: tickAsset,
  lever: leverAsset,
  land: landAsset,
  success: successAsset,
  stamp: stampAsset,
  confetti: confettiAsset,
  negative: negativeAsset,
  hanger: hangerAsset,
  shutter: shutterAsset,
  flip: flipAsset,
  peel: peelAsset,
  switch: switchAsset,
} as const;

export type SfxName = keyof typeof sources;

const players: Partial<Record<SfxName, AudioPlayer>> = {};
let enabled = true;
let ready = false;
let soundEpoch = 0;
const voices = new Map<SfxName, number>();
let voiceSerial = 0;
const requests: Partial<Record<SfxName, number>> = {};
const lastPlayed: Partial<Record<SfxName, number>> = {};

export async function preloadSfx() {
  if (ready) return;
  ready = true;
  try {
    // "ambient" behaviour: respect the silent switch, never interrupt the user's music.
    await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
  } catch {}
  for (const name of Object.keys(sources) as SfxName[]) {
    try {
      const p = createAudioPlayer(sources[name]);
      p.volume = name === 'tick' ? 0.35 : 0.6;
      players[name] = p;
    } catch {}
  }
}

export function setSoundEnabled(on: boolean) {
  enabled = on;
  soundEpoch += 1;
  if (!on) { voices.clear(); Object.values(players).forEach((player) => { try { player?.pause(); } catch {} }); }
}

export async function play(name: SfxName, opts?: { rate?: number; volume?: number }) {
  if (!enabled) return;
  const p = players[name];
  if (!p) return;
  const now = Date.now();
  if (now - (lastPlayed[name] ?? 0) < (name === 'tick' ? 30 : 65)) return;
  lastPlayed[name] = now;
  const request = (requests[name] ?? 0) + 1;
  requests[name] = request;
  const epoch = soundEpoch;
  const voice = ++voiceSerial;
  // Reserve before awaiting seek: late async completions cannot exceed two voices.
  if (voices.has(name)) { try { p.pause(); } catch {} voices.delete(name); }
  while (voices.size >= 2) {
    const oldest = voices.keys().next().value!;
    try { players[oldest]?.pause(); } catch {}
    voices.delete(oldest);
  }
  voices.set(name, voice);
  try {
    p.setPlaybackRate(opts?.rate ?? 1, 'low');
    p.volume = opts?.volume ?? (name === 'tick' ? 0.25 : 0.45);
    await p.seekTo(0);
    if (enabled && soundEpoch === epoch && requests[name] === request && voices.get(name) === voice) p.play();
  } catch { if (voices.get(name) === voice) voices.delete(name); }
}
