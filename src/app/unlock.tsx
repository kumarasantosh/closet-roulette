// "Unlock my outfit": the yellow & black spin screen, with the wheel swapped for a
// motion-graphics padlock. Hold to charge the ring; on release of the shackle the
// lock bursts, three cards flip out of the light and settle into the outfit slots.
// Every visual runs on the UI thread off a few shared values; JS only schedules
// the sound/haptic cues and calls the outfit engine once.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  cancelAnimation, Easing, interpolate, useAnimatedProps, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { SpritePlayer } from '../features/yellow/SpritePlayer';
import { scheduleOnRN } from 'react-native-worklets';
import { useStore } from '../store/store';
import { useLocalDate } from '../hooks/useLocalDate';
import { slotOf, spin } from '../domain/engine';
import { dailySpins } from '../domain/rewards';
import type { Item, Outfit } from '../domain/types';
import { cue, haptic } from '../sound/feedback';
import { Action, Glyph, Label, Photo } from '../features/yellow/ui';
import { Y } from '../features/yellow/design';
import { WearCelebration } from '../features/yellow/motion';
import { available, canWear, revealedLook } from '../domain/outfit-actions';
import { today } from '../domain/dates';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const LIMIT = 3;
const HOLD_MS = 1100;
const RING_R = 118;
const RING_LEN = 2 * Math.PI * RING_R;
const SLOT_LABELS = ['Top', 'Bottom', 'Shoes'];
const out = Easing.bezier(0.15, 0.9, 0.25, 1);

type Phase = 'locked' | 'charging' | 'bursting' | 'revealed';

export default function UnlockScreen() {
  const date = useLocalDate();
  return <DailyUnlock key={date} date={date} />;
}

function DailyUnlock({ date }: { date: string }) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height } = useWindowDimensions();
  const width = Platform.OS === 'web' ? Math.min(windowWidth, 390) : windowWidth;
  const reduced = useReducedMotion();
  const profile = useStore((s) => s.profile);
  const items = useStore((s) => s.items);
  const used = dailySpins(profile);
  const left = Math.max(0, LIMIT - used);

  const [phase, setPhase] = useState<Phase>('locked');
  const [outfit, setOutfit] = useState<Outfit | null>(null);
  const [note, setNote] = useState('');
  const [celebrating, setCelebrating] = useState(false);
  const holding = useRef(false);
  const wearing = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // ---------- motion values ----------
  const charge = useSharedValue(0); // 0→1 while holding
  const shackle = useSharedValue(0); // 0 closed → 1 open
  const burst = useSharedValue(0); // lock explodes into rings
  const reveal = useSharedValue(0); // cards fly out
  const ambient = useSharedValue(0); // idle rotation of the dashed rings
  const shake = useSharedValue(0);

  useFocusEffect(useCallback(() => {
    const run = () => { if (!reduced) ambient.set(withRepeat(withTiming(1, { duration: 14000, easing: Easing.linear }), -1, false)); };
    const stop = () => {
      cancelAnimation(ambient);
      if (holding.current) {
        holding.current = false;
        cancelAnimation(charge); charge.set(0);
        timers.current.forEach(clearTimeout); timers.current = [];
        setPhase('locked');
      }
    };
    run();
    const listener = AppState.addEventListener('change', (state) => state === 'active' ? run() : stop());
    return () => { stop(); listener.remove(); };
  }, [reduced, ambient, charge]));

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const pieces: (Item | undefined)[] = outfit
    ? outfit.slots.one_piece
      ? [byId.get(outfit.slots.one_piece), outfit.slots.layer ? byId.get(outfit.slots.layer) : undefined, byId.get(outfit.slots.shoes ?? '')]
      : [byId.get(outfit.slots.top ?? ''), byId.get(outfit.slots.bottom ?? ''), byId.get(outfit.slots.shoes ?? '')]
    : [undefined, undefined, undefined];
  const labels = outfit?.slots.one_piece ? ['Dress', outfit.slots.layer ? 'Layer' : '—', 'Shoes'] : SLOT_LABELS;

  // ---------- generate (engine) ----------
  function generate(): Outfit | null {
    const s = useStore.getState();
    if (date !== today() || dailySpins(s.profile) >= LIMIT || s.outfits.some((o) => o.date === date && o.state === 'worn')) {
      setNote('Today’s outfit is logged or all unlocks are used.'); return null;
    }
    const weather = s.weather[date];
    const active = s.items.filter((i) => !i.archived);
    if (!active.length) {
      setNote('Add clothes first, then unlock.');
      return null;
    }
    if (!weather) {
      setNote('Reading the forecast. Try again in a moment.');
      return null;
    }
    const pin = s.profile.pinnedItem?.date === date ? active.find((i) => i.id === s.profile.pinnedItem?.id && available(i, date)) : undefined;
    const previous = s.outfits.find((o) => o.date === date && o.state === 'proposed' && revealedLook(o, date));
    const r = spin({ date, weather, profile: s.profile, items: s.items, history: s.outfits, taste: s.taste, locks: { ...previous?.locks, ...(pin ? { [slotOf(pin)]: pin.id } : {}) } });
    if (!r.ok) {
      setNote(`Add ${r.missing.join(', ').replaceAll('_', ' ')} to unlock a full outfit.`);
      return null;
    }
    s.saveOutfit(r.outfit);
    s.countSpin();
    s.markFullSpin(date);
    return r.outfit;
  }

  // ---------- hold to unlock ----------
  function startHold() {
    if (holding.current || (phase !== 'locked' && phase !== 'revealed')) return;
    if (left <= 0) {
      cue('negative');
      setNote('All three unlocks used. Your next unlock is tomorrow.');
      return;
    }
    if (phase === 'revealed') reset();
    setNote('');
    holding.current = true;
    setPhase('charging');
    cue('lever');
    if (reduced) {
      holding.current = false;
      // Reduce Motion: no hold, show the settled frame.
      const o = generate();
      if (!o) return setPhase('locked');
      setOutfit(o);
      shackle.set(1);
      reveal.set(1);
      setPhase('revealed');
      cue('success');
      return;
    }
    charge.set(withTiming(1, { duration: HOLD_MS, easing: Easing.inOut(Easing.quad) }, (done) => {
      if (done) scheduleOnRN(unlock);
    }));
    // Haptic ticks as the ring fills.
    for (let k = 1; k <= 8; k++) at((HOLD_MS * k) / 9, () => haptic('selection'));
  }

  function cancelHold() {
    if (phase !== 'charging' || charge.value >= 1) return;
    holding.current = false;
    cancelAnimation(charge);
    timers.current.forEach(clearTimeout);
    timers.current = [];
    charge.set(withSpring(0, { damping: 18, stiffness: 220 }));
    shake.set(withSequence(withTiming(6, { duration: 40 }), withTiming(-6, { duration: 40 }), withTiming(0, { duration: 40 })));
    setPhase('locked');
    setNote('Keep holding to unlock.');
  }

  function unlock() {
    if (!holding.current) return;
    holding.current = false;
    const o = generate();
    if (!o) {
      charge.set(withTiming(0, { duration: 200 }));
      setPhase('locked');
      cue('negative');
      return;
    }
    setOutfit(o);
    setPhase('bursting');
    // 0ms shackle snaps open
    cue('stamp');
    shackle.set(withTiming(1, { duration: 500, easing: Easing.linear }));
    // 220ms lock bursts into rings
    at(220, () => {
      cue('pop');
      burst.set(withTiming(1, { duration: 520, easing: out }));
    });
    // 420ms cards fly out, staggered
    at(420, () => {
      cue('swish');
      reveal.set(withTiming(1, { duration: 900, easing: out }));
    });
    [0, 1, 2].forEach((k) => at(620 + k * 160, () => cue('land', { rate: 1 + k * 0.06 })));
    at(1250, () => {
      setPhase('revealed');
      cue('success');
      charge.set(withTiming(0, { duration: 500, easing: out }));
      burst.set(withDelay(250, withSpring(0, { damping: 14, stiffness: 160 })));
    });
  }

  function reset() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    charge.set(0);
    shackle.set(0);
    burst.set(0);
    reveal.set(0);
    setOutfit(null);
  }

  function wear() {
    const s = useStore.getState();
    if (wearing.current || !canWear(outfit ?? undefined, s.outfits, s.items, today())) { setNote('This outfit changed. Return home to unlock a fresh look.'); return; }
    wearing.current = true;
    s.wearOutfit(outfit!.id);
    setCelebrating(true);
    at(1400, () => router.replace('/'));
  }

  // ---------- animated styles ----------
  const sheetH = 320;
  const stageTop = Math.min(insets.top + 112, Math.max(insets.top + 80, height - sheetH - insets.bottom - 188));
  const stageSize = Math.max(140, Math.min(width - 48, 300, height - sheetH - insets.bottom - stageTop - 48));
  const lockSize = Math.round(Math.min(172, stageSize * 0.59));
  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: RING_LEN * (1 - charge.value) }));
  const ringsSpin = useAnimatedStyle(() => ({ transform: [{ rotate: `${ambient.value * 360}deg` }] }));
  const ringsSpinBack = useAnimatedStyle(() => ({ transform: [{ rotate: `${-ambient.value * 216}deg` }] }));
  const lockStyle = useAnimatedStyle(() => {
    const b = burst.value;
    const breathe = 1 + charge.value * 0.06 + Math.sin(charge.value * Math.PI * 10) * 0.012 * charge.value;
    return {
      opacity: 1 - b,
      transform: [{ translateX: shake.value }, { scale: breathe * (1 + b * 0.6) }],
    };
  });
  const lockFrame = useDerivedValue(() => shackle.value > 0 ? 11 + shackle.value * 12 : charge.value * 11);
  const glowStyle = useAnimatedStyle(() => ({
    opacity: (reduced ? 0 : 0.18 + 0.06 * Math.sin(ambient.value * Math.PI * 6)) + charge.value * 0.5 * (1 - burst.value) + burst.value * (1 - burst.value) * 1.6,
    transform: [{ scale: 0.86 + charge.value * 0.26 + burst.value * 0.9 }],
  }));


  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, Y.gutter) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.back}>
          <Glyph name="back" color={Y.white} size={18} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Label size={34} color={Y.white} style={{ fontFamily: Y.serif, lineHeight: 36 }}>Unlock your look</Label>
          <Label size={15} color={Y.greyOnInk} style={{ marginTop: 2 }}>
            {phase === 'charging' ? 'Keep holding…' : phase === 'bursting' ? 'Unlocking…' : phase === 'revealed' ? 'Your look is ready' : `${left} of ${LIMIT} reveals left today`}
          </Label>
        </View>
      </View>

      {/* Stage: motion graphics */}
      <View style={[styles.stage, { top: stageTop, width: stageSize, height: stageSize, left: (width - stageSize) / 2 }]}>
        <Animated.View style={[StyleSheet.absoluteFill, glowStyle]} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 300 300">
            <Defs><RadialGradient id="halo">
              <Stop offset="0" stopColor={Y.yellow} />
              <Stop offset="1" stopColor={Y.yellow} stopOpacity={0} />
            </RadialGradient></Defs>
            <Circle cx={150} cy={150} r={145} fill="url(#halo)" />
          </Svg>
        </Animated.View>
        <Svg width={stageSize} height={stageSize} viewBox="0 0 300 300" style={StyleSheet.absoluteFill} pointerEvents="none">
          <Circle cx={150} cy={150} r={RING_R} stroke={Y.inkSoft} strokeWidth={10} fill="none" />
          <AnimatedCircle
            cx={150} cy={150} r={RING_R} stroke={Y.yellow} strokeWidth={10} strokeLinecap="round" fill="none"
            strokeDasharray={`${RING_LEN} ${RING_LEN}`} animatedProps={ringProps} transform="rotate(-90 150 150)"
          />
        </Svg>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringsSpin]}><Svg width={stageSize} height={stageSize} viewBox="0 0 300 300"><Circle cx={150} cy={150} r={146} stroke={Y.inkLine} strokeWidth={2} strokeDasharray="2 10" fill="none" /></Svg></Animated.View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringsSpinBack]}><Svg width={stageSize} height={stageSize} viewBox="0 0 300 300"><Circle cx={150} cy={150} r={134} stroke={Y.inkLine} strokeWidth={1.5} strokeDasharray="22 14" fill="none" /></Svg></Animated.View>
        <BurstRings progress={burst} size={stageSize} />
        <Shards progress={burst} size={stageSize} />

        {/* The padlock (hold target) */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={phase === 'revealed' ? 'Unlock another outfit' : 'Press and hold to unlock your outfit'}
          accessibilityHint={reduced ? undefined : 'Hold for about a second, or tap the unlock button below'}
          onPressIn={reduced ? undefined : startHold}
          onPressOut={reduced ? undefined : cancelHold}
          onPress={reduced ? startHold : undefined}
          disabled={phase === 'bursting'}
          style={[styles.lockHit, { width: lockSize, height: lockSize + 18 }]}
        >
          <Animated.View style={[styles.lockWrap, lockStyle]}>
            <SpritePlayer name="lock" size={lockSize} frame={lockFrame} />
            <Label size={15} color={Y.white} style={{ fontFamily: Y.medium }}>
              {phase === 'revealed' ? 'Again' : 'Hold'}
            </Label>
          </Animated.View>
        </Pressable>

        {/* Cards fly out of the lock */}
        {outfit &&
          pieces.map((it, k) => <FlyCard key={k} k={k} item={it} progress={reveal} stage={stageSize} />)}
      </View>

      {note ? (
        <Label size={13} color={Y.yellow} style={[styles.note, { top: stageTop + stageSize + 14 }]}>
          {note}
        </Label>
      ) : null}

      {/* Bottom sheet, as in the design: today's fit + wear */}
      <View style={[styles.sheet, { height: sheetH + insets.bottom, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.sheetHead}>
          <Label size={19} style={{ fontFamily: Y.medium }}>Today’s look</Label>
          <Label size={13} color={Y.grey}>{phase === 'revealed' ? 'Tap a piece for details' : 'Locked'}</Label>
        </View>
        <View style={styles.slots}>
          {[0, 1, 2].map((k) => (
            <Slot key={k} k={k} label={labels[k]} item={phase === 'revealed' ? pieces[k] : undefined} />
          ))}
        </View>
        <Action
          arrow
          label={phase === 'revealed' ? 'Wear this look' : `Reveal look · ${left} left`}
          disabled={celebrating || phase === 'charging' || phase === 'bursting' || (phase === 'locked' && left <= 0)}
          onPress={() => { if (phase === 'revealed') wear(); else if (reduced) startHold(); else if (!holding.current) { charge.set(1); holding.current = true; unlock(); } }}
          style={{ marginTop: 12 }}
        />
      </View>
      {celebrating && <WearCelebration />}
    </View>
  );
}

// ---------- pieces of the motion graphic ----------

function BurstRings({ progress, size }: { progress: SharedValue<number>; size: number }) {
  return (
    <>
      {[0, 1, 2].map((k) => (
        <BurstRing key={k} k={k} progress={progress} size={size} />
      ))}
    </>
  );
}

function BurstRing({ k, progress, size }: { k: number; progress: SharedValue<number>; size: number }) {
  const s = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, progress.value * 1.3 - k * 0.15));
    return { opacity: p > 0 && p < 1 ? 1 - p : 0, transform: [{ scale: 0.3 + p * (1.4 + k * 0.25) }] };
  });
  return <Animated.View pointerEvents="none" style={[styles.burstRing, { width: size * 0.6, height: size * 0.6, borderRadius: size * 0.3, left: size * 0.2, top: size * 0.2, borderWidth: 3 - k }, s]} />;
}

function Shards({ progress, size }: { progress: SharedValue<number>; size: number }) {
  return (
    <>
      {Array.from({ length: 12 }, (_, i) => (
        <Shard key={i} i={i} progress={progress} size={size} />
      ))}
    </>
  );
}

function Shard({ i, progress, size }: { i: number; progress: SharedValue<number>; size: number }) {
  const a = (i / 12) * Math.PI * 2 + 0.2;
  const dist = size * (0.42 + (i % 3) * 0.06);
  const s = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: p > 0 && p < 1 ? 1 - p * p : 0,
      transform: [
        { translateX: Math.cos(a) * dist * p },
        { translateY: Math.sin(a) * dist * p },
        { rotate: `${a + p * 3}rad` },
        { scale: 1 - p * 0.5 },
      ],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.shard, { left: size / 2 - 5, top: size / 2 - 12, backgroundColor: i % 3 ? Y.yellow : Y.white }, s]} />;
}

function FlyCard({ k, item, progress, stage }: { k: number; item?: Item; progress: SharedValue<number>; stage: number }) {
  // Cards burst up out of the lock, fan out, then drop toward their slot below.
  const fanX = (k - 1) * stage * 0.34;
  const s = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, progress.value * 1.25 - k * 0.12));
    const rise = interpolate(p, [0, 0.45, 1], [0, -stage * 0.18, stage * 0.95]);
    const x = interpolate(p, [0, 0.45, 1], [0, fanX, fanX * 0.92]);
    return {
      opacity: p <= 0 ? 0 : p > 0.92 ? (1 - p) / 0.08 : 1,
      transform: [
        { translateX: x },
        { translateY: rise },
        { perspective: 800 },
        { rotateY: `${interpolate(p, [0, 0.4], [90, 0], 'clamp')}deg` },
        { rotate: `${interpolate(p, [0, 0.45, 1], [0, (k - 1) * 12, 0])}deg` },
        { scale: interpolate(p, [0, 0.45, 1], [0.4, 1, 0.8]) },
      ],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.fly, { left: stage / 2 - 46, top: stage / 2 - 60 }, s]}>
      <Photo item={item} />
    </Animated.View>
  );
}

function Slot({ k, label, item }: { k: number; label: string; item?: Item }) {
  const pop = useSharedValue(0);
  useEffect(() => {
    pop.set(item ? withDelay(k * 90, withSpring(1, { damping: 11, stiffness: 180 })) : 0);
  }, [item, k, pop]);
  const s = useAnimatedStyle(() => ({ opacity: item ? pop.value : 1, transform: [{ scale: item ? 0.85 + pop.value * 0.15 : 1 }] }));
  return (
    <Pressable
      disabled={!item}
      accessibilityRole="button"
      accessibilityLabel={item ? `${label}: ${item.name}` : `${label}, locked`}
      onPress={() => item && router.push(`/item/${item.id}`)}
      style={{ flex: 1 }}
    >
      <View style={styles.slotBox}>
        {item ? (
          <Animated.View style={[StyleSheet.absoluteFill, s]}>
            <Photo item={item} />
          </Animated.View>
        ) : (
          <View style={styles.slotEmpty}>
            <Svg width={20} height={26} viewBox="0 0 20 26">
              <Path d="M4 12 V8 A6 6 0 0 1 16 8 V12" stroke={Y.greyOnInk} strokeWidth={2.2} fill="none" />
              <Rect x={1} y={12} width={18} height={13} rx={4} fill={Y.greyOnInk} />
            </Svg>
          </View>
        )}
      </View>
      <Label size={12} color={Y.grey} style={{ marginTop: 6 }}>{label}</Label>
      <Label size={13} lines={2} style={{ lineHeight: 16, minHeight: 32 }}>{item?.name ?? ''}</Label>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Y.ink },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: Y.gutter },
  back: { width: 48, height: 48, borderRadius: 23, borderWidth: 1.5, borderColor: Y.inkLine, alignItems: 'center', justifyContent: 'center' },
  stage: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  lockHit: { alignItems: 'center', justifyContent: 'flex-end' },
  lockWrap: { alignItems: 'center' },
  burstRing: { position: 'absolute', borderColor: Y.yellow },
  shard: { position: 'absolute', width: 10, height: 24, borderRadius: 3 },
  fly: { position: 'absolute', width: 92, height: 120, borderRadius: 18, overflow: 'hidden', backgroundColor: Y.tile, borderWidth: 3, borderColor: Y.white },
  note: { position: 'absolute', left: 24, right: 24, textAlign: 'center', letterSpacing: 0.6 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: Y.white, paddingHorizontal: Y.gutter, paddingTop: 16 },
  sheetHead: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between', alignItems: 'baseline' },
  slots: { flexDirection: 'row', gap: 10, marginTop: 12 },
  slotBox: { height: 108, borderRadius: 16, backgroundColor: Y.surface, overflow: 'hidden' },
  slotEmpty: { ...StyleSheet.absoluteFill, margin: 8, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Y.greyOnInk, alignItems: 'center', justifyContent: 'center' },
});
