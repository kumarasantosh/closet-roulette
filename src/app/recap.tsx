// Weekly recap (spec §4.8): a tap-through story of the last seven days.
// Each page auto-advances; hold to pause, tap the left third to go back.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { RecapShare } from '../features/recap/RecapShare';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { cancelAnimation, Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useStore } from '../store/store';
import { useVisibleOutfits } from '../hooks/useVisibleOutfits';
import { useLocalDate } from '../hooks/useLocalDate';
import { coverage, ghosts, streakOf } from '../domain/engine';
import { COLOR } from '../domain/catalog';
import { addDays, DAY_SHORT, parseYmd, weekday, MONTH_SHORT } from '../domain/dates';
import { weekKey } from '../domain/habit';
import type { Item } from '../domain/types';
import { cue } from '../sound/feedback';
import { Illustration, Action, Glyph, Label, Photo } from '../features/yellow/ui';
import { Y } from '../features/yellow/design';

const PAGE_MS = 4200;
const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Recap() {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const date = useLocalDate();
  const outfits = useVisibleOutfits(date);
  const items = useStore((s) => s.items);
  const profile = useStore((s) => s.profile);
  const from = addDays(date, -6);
  // One look per day: keep the latest worn outfit for each date.
  const week = useMemo(() => [...new Map(outfits.filter((o) => o.state === 'worn' && o.date >= from && o.date <= date).map((o) => [o.date, o])).values()], [outfits, from, date]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const counts = new Map<string, number>();
  week.forEach((o) => Object.values(o.slots).forEach((id) => id && counts.set(id, (counts.get(id) ?? 0) + 1)));
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const star: Item | undefined = top ? byId.get(top[0]) : undefined;
  const colours = new Map<string, number>();
  week.forEach((o) => Object.values(o.slots).forEach((id) => { const c = id && byId.get(id)?.colors[0]; if (c) colours.set(c, (colours.get(c) ?? 0) + 1); }));
  const palette = [...colours.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const streak = streakOf(outfits, date, profile.frozenDays);
  const cover = coverage(items, outfits, date, 7);
  const ghost = ghosts(items.filter((i) => !i.archived), date)[0];
  const range = `${parseYmd(from).getDate()} ${MONTH_SHORT[parseYmd(from).getMonth()]} – ${parseYmd(date).getDate()} ${MONTH_SHORT[parseYmd(date).getMonth()]}`.toUpperCase();

  const pages = [
    { key: 'week', bg: Y.ink },
    ...(star ? [{ key: 'star', bg: Y.yellow }] : []),
    ...(palette.length ? [{ key: 'colours', bg: Y.white }] : []),
    { key: 'streak', bg: Y.yellow },
    { key: 'coverage', bg: Y.ink },
    { key: 'end', bg: Y.yellow },
  ];
  const [page, setPage] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => { const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active')); return () => sub.remove(); }, []);
  const progress = useSharedValue(0);
  const held = useRef(false);
  const longPress = useRef(false);
  const current = pages[Math.min(page, pages.length - 1)];
  const dark = current.bg === Y.ink;

  useEffect(() => { useStore.getState().setProfile({ lastRecapWeek: weekKey(date) }); }, [date]);

  const go = (n: number) => {
    if (n < 0) n = 0;
    if (n >= pages.length) { leave(); return; }
    cue(n > page ? 'flip' : 'chip');
    setPage(n);
  };
  const run = (from01: number) => {
    if (held.current || shareOpen || !appActive || !focused || reduced) return;
    if (page === pages.length - 1) { progress.set(1); return; }
    progress.set(from01);
    progress.set(withTiming(1, { duration: PAGE_MS * (1 - from01), easing: Easing.linear }, (done) => { if (done) scheduleOnRN(go, page + 1); }));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(0); return () => cancelAnimation(progress); }, [page]);
  // Preserve progress while the app, share sheet or screen is inactive.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(progress.value); return () => cancelAnimation(progress); }, [appActive, focused, shareOpen, reduced]);

  return <View style={[styles.screen, { backgroundColor: current.bg }]}>
    {shareOpen && <RecapShare range={range} looks={week.length} streak={streak} coverage={cover} pieces={[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)).filter((i): i is Item => !!i).slice(0, 4)} onClose={() => setShareOpen(false)} />}
    <StatusBar style={dark ? 'light' : 'dark'} />
    <View style={[styles.bars, { top: insets.top + 8 }]}>{pages.map((p, i) => <Bar key={p.key} state={i < page ? 1 : i > page ? 0 : -1} progress={progress} dark={dark} />)}</View>
    <Pressable accessibilityLabel="Close recap" onPress={() => leave()} style={[styles.close, { top: insets.top + 22 }]}><Glyph name="close" color={dark ? Y.white : Y.ink} /></Pressable>

    <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Next page"
      onPressIn={() => { longPress.current = false; cancelAnimation(progress); }}
      onLongPress={() => { held.current = true; longPress.current = true; }} delayLongPress={250}
      onPressOut={() => { held.current = false; run(progress.value); }}
      onPress={(e) => { if (!longPress.current) go(e.nativeEvent.locationX < 120 ? page - 1 : page + 1); }}
    />

    <View pointerEvents="box-none" style={[styles.body, { paddingTop: insets.top + 70, paddingBottom: insets.bottom + 30 }]}>
      <Animated.View key={current.key} entering={reduced ? FadeIn : FadeInDown.duration(420)} pointerEvents="box-none" style={{ flex: 1 }}>
        {current.key === 'week' && <>
          <Label size={13} color={Y.greyOnInk} style={styles.track}>YOUR WEEK · {range}</Label>
          <Label size={64} color={Y.white} style={styles.big}>{week.length}<Label size={34} color={Y.greyOnInk}> / 7</Label></Label>
          <Label size={24} color={Y.white}>{week.length >= 7 ? 'A perfect week. Every single day.' : week.length >= 4 ? 'Most days, sorted in seconds.' : week.length ? 'A start. Next week, go for more.' : 'A quiet week. Unlock one tomorrow.'}</Label>
          {!week.length && <Illustration name="recap" />}
          <View style={styles.days}>{Array.from({ length: 7 }, (_, k) => addDays(from, k)).map((d, k) => {
            const on = week.some((o) => o.date === d);
            return <Animated.View key={d} entering={reduced ? FadeIn : ZoomIn.delay(300 + k * 90).springify()} style={[styles.day, on && { backgroundColor: Y.yellow }]}><Label size={11} color={on ? Y.ink : Y.greyOnInk}>{DAY_SHORT[weekday(d)][0]}</Label></Animated.View>;
          })}</View>
        </>}
        {current.key === 'star' && star && <>
          <Label size={13} style={styles.track}>MOST VALUABLE PIECE</Label>
          <Pop><View style={styles.starPhoto}><Photo item={star} /></View></Pop>
          <Label size={30} style={{ textTransform: 'uppercase', lineHeight: 34 }}>{star.name}</Label>
          <Label size={18}>Worn {top![1]} {top![1] === 1 ? 'time' : 'times'} this week.</Label>
        </>}
        {current.key === 'colours' && <>
          <Label size={13} color={Y.grey} style={styles.track}>YOUR COLOURS</Label>
          <Label size={36} style={{ lineHeight: 40, marginTop: 6 }}>{COLOR[palette[0][0]]?.label ?? palette[0][0]} ran the week.</Label>
          <View style={{ gap: 10, marginTop: 30 }}>{palette.map(([c, n], k) => <Stripe key={c} hex={COLOR[c]?.hex ?? Y.grey} share={n / palette[0][1]} label={`${COLOR[c]?.label ?? c} · ${n}`} delay={200 + k * 120} />)}</View>
        </>}
        {current.key === 'streak' && <>
          <Label size={13} style={styles.track}>STREAK</Label>
          <Pop><Label size={140} style={[styles.big, { lineHeight: 150 }]}>{streak}</Label></Pop>
          <Label size={24}>{streak === 1 ? 'day' : 'days'} in a row.</Label>
          <Label size={16} style={{ marginTop: 10 }}>{streak >= 7 ? `${profile.streakFreezes} streak ${profile.streakFreezes === 1 ? 'freeze' : 'freezes'} saved for a lazy day.` : `${7 - (streak % 7)} more ${7 - (streak % 7) === 1 ? 'day' : 'days'} to earn a streak freeze.`}</Label>
        </>}
        {current.key === 'coverage' && <>
          <Label size={13} color={Y.greyOnInk} style={styles.track}>CLOSET COVERAGE</Label>
          <Label size={96} color={Y.yellow} style={styles.big}>{cover}%</Label>
          <Label size={22} color={Y.white}>of your closet saw daylight this week.</Label>
          {ghost && <View style={styles.ghost}><View style={styles.ghostPhoto}><Photo item={ghost} /></View><View style={{ flex: 1 }}><Label size={11} color={Y.greyOnInk} style={styles.track}>BOUNTY FOR NEXT WEEK</Label><Label size={16} color={Y.white} style={{ textTransform: 'uppercase' }}>{ghost.name}</Label><Label size={12} color={Y.yellow}>+50 chips if you wear it</Label></View></View>}
        </>}
        {current.key === 'end' && <>
          <Label size={13} style={styles.track}>THAT’S A WRAP</Label>
          <Label size={52} style={[styles.big, { lineHeight: 56 }]}>SEE YOU{'\n'}MONDAY.</Label>
          <View style={{ flex: 1 }} />
          <View style={{ gap: 10 }}>
            <Action arrow label="Share my week" onPress={() => { cancelAnimation(progress); setShareOpen(true); }} />
            <Action white label="Done" onPress={() => leave()} />
          </View>
        </>}
      </Animated.View>
    </View>
  </View>;
}

function Bar({ state, progress, dark }: { state: number; progress: import('react-native-reanimated').SharedValue<number>; dark: boolean }) {
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: state === -1 ? progress.value : state }] }));
  return <View style={[styles.bar, { backgroundColor: dark ? '#333' : 'rgba(0,0,0,0.15)' }]}><Animated.View style={[{ height: 3, transformOrigin: 'left', backgroundColor: dark ? Y.yellow : Y.ink }, fill]} /></View>;
}

function Pop({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const s = useSharedValue(reduced ? 1 : 0.6);
  useEffect(() => { s.set(reduced ? 1 : withSpring(1, { damping: 9, stiffness: 160 })); if (!reduced) cue('pop'); }, [s, reduced]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return <Animated.View style={[{ marginVertical: 16 }, st]}>{children}</Animated.View>;
}

function Stripe({ hex, share, label, delay }: { hex: string; share: number; label: string; delay: number }) {
  const reduced = useReducedMotion();
  const w = useSharedValue(reduced ? share : 0);
  useEffect(() => { w.set(reduced ? share : withDelay(delay, withSpring(share, { damping: 14 }))); }, [w, share, delay, reduced]);
  const st = useAnimatedStyle(() => ({ width: `${Math.max(0.18, Math.min(1, w.value)) * 100}%` }));
  return <View style={{ gap: 4 }}>
    <Label size={15} style={{ fontFamily: Y.medium }}>{label}</Label>
    <Animated.View style={[{ height: 24, borderRadius: 12, backgroundColor: hex, borderWidth: 1, borderColor: Y.line }, st]} />
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bars: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', gap: 4, zIndex: 3 },
  bar: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' },
  close: { position: 'absolute', right: 16, zIndex: 4, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, paddingHorizontal: 20 },
  track: { letterSpacing: 1.2 },
  big: { fontFamily: Y.medium, lineHeight: 72, marginVertical: 12 },
  days: { flexDirection: 'row', gap: 6, marginTop: 24 },
  day: { flex: 1, maxWidth: 40, aspectRatio: 1, borderRadius: 20, backgroundColor: '#222', alignItems: 'center', justifyContent: 'center' },
  starPhoto: { height: 300, maxHeight: '45%', borderRadius: 24, overflow: 'hidden', backgroundColor: Y.white },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 24, padding: 12, borderRadius: Y.cardRadius, backgroundColor: Y.inkSoft },
  ghostPhoto: { backgroundColor: Y.surface, width: 70, height: 70, borderRadius: 20, overflow: 'hidden' },
});
