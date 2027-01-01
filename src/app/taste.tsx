// "Would you wear it?" (spec §10.7): ten quick outfits built from the user's own
// closet. Swipe right (or tap YES) to teach the ranker what you like.
import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useStore } from '../store/store';
import { useLocalDate } from '../hooks/useLocalDate';
import { comboHash, spin } from '../domain/engine';
import { addDays } from '../domain/dates';
import { fallbackWeek } from '../domain/weather';
import type { Item, Outfit } from '../domain/types';
import { cue } from '../sound/feedback';
import { Illustration, Action, IconButton, Header, Label, Photo } from '../features/yellow/ui';
import { Y } from '../features/yellow/design';

const ROUNDS = 10;
const ORDER = ['layer', 'top', 'one_piece', 'bottom', 'shoes'] as const;
const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Taste() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const date = useLocalDate();
  const deck = useMemo(() => buildDeck(date), [date]);
  const items = useStore((s) => s.items);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const [i, setI] = useState(0);
  const [likes, setLikes] = useState(0);
  const x = useSharedValue(0);
  const animating = useSharedValue(false);
  const reduced = useReducedMotion();
  const answered = useRef(new Set<string>());
  const card = deck[i];

  const answer = useCallback((liked: boolean) => {
    if (!card || answered.current.has(card.id)) return;
    answered.current.add(card.id);
    useStore.getState().learnTaste(card.features, liked);
    cue(liked ? 'pop' : 'swish');
    if (liked) setLikes((n) => n + 1);
    if (i + 1 >= deck.length) { useStore.getState().setProfile({ tasteGameDone: true }); cue('success'); }
    x.set(0);
    animating.set(false);
    setI((n) => n + 1);
  }, [card, i, deck.length, x, animating]);
  const fling = (liked: boolean) => { if (animating.value || !card) return; animating.set(true); x.set(withTiming((liked ? 1 : -1) * width * 1.3, { duration: reduced ? 0 : 220 }, (done) => { if (done) scheduleOnRN(answer, liked); })); };

  // Gesture callbacks run after render; scheduleOnRN invokes the ref-guarded vote on release.
  // eslint-disable-next-line react-hooks/refs
  const pan = Gesture.Pan().onUpdate((e) => { if (!animating.value) x.set(e.translationX); }).onEnd((e) => {
    if (animating.value) return;
    if (Math.abs(e.translationX) > width * 0.28 || Math.abs(e.velocityX) > 900) {
      const liked = e.translationX > 0;
      animating.set(true);
      x.set(withTiming((liked ? 1 : -1) * width * 1.3, { duration: reduced ? 0 : 200 }, (done) => { if (done) scheduleOnRN(answer, liked); }));
    } else x.set(withSpring(0, { damping: 15 }));
  }).onFinalize((_e, success) => { if (!success && !animating.value) x.set(withSpring(0, { damping: 15 })); });
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${reduced ? 0 : interpolate(x.value, [-width, width], [-14, 14])}deg` }] }));
  const yes = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [20, 120], [0, 1], 'clamp') }));
  const no = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-120, -20], [1, 0], 'clamp') }));

  const done = !card;
  return <View style={{ flex: 1, backgroundColor: Y.white, paddingTop: Math.max(insets.top + 8, Y.gutter), paddingBottom: insets.bottom + 16 }}>
    <Header title="Style check" subtitle="Would you wear this look?"><IconButton glyph="close" label="Close" onPress={leave} /></Header>
    {!deck.length ? <View style={styles.center}><Illustration name="taste" size={156} /><View style={{ height: 24 }} /><Label size={22} style={{ textAlign: 'center' }}>Add a top, a bottom and shoes first. Then we can play.</Label><Action label="Add clothes" onPress={() => router.replace('/add')} style={{ alignSelf: 'stretch', marginTop: 20 }} /></View>
      : done ? <Animated.View entering={ZoomIn.springify()} style={styles.center}>
        <Label size={80} style={{ fontFamily: Y.medium }}>{likes}<Label size={36} color={Y.grey}>/{deck.length}</Label></Label>
        <Label size={20} style={{ textAlign: 'center' }}>Got it. Your spins now lean toward what you said yes to.</Label>
        <Action arrow label="Reveal today’s look" onPress={() => router.replace('/unlock')} style={{ alignSelf: 'stretch', marginTop: 24 }} />
        <Action white label="Done" onPress={leave} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      </Animated.View>
      : <>
        <View style={styles.progress}>{deck.map((_, k) => <View key={k} style={[styles.dot, k < i && { backgroundColor: Y.ink }, k === i && { backgroundColor: Y.yellow, width: 18 }]} />)}</View>
        <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 12 }}>
          {deck[i + 1] && <View style={[styles.card, styles.under]} />}
          <GestureDetector gesture={pan}>
            <Animated.View key={card.id} entering={FadeIn.duration(200)} style={[styles.card, cardStyle]}>
              <Look outfit={card} byId={byId} />
              <Animated.View style={[styles.stamp, { left: 18, borderColor: Y.mint }, yes]}><Label size={22} color={Y.mint} style={{ fontFamily: Y.medium }}>YES</Label></Animated.View>
              <Animated.View style={[styles.stamp, { right: 18, borderColor: Y.danger }, no]}><Label size={22} color={Y.danger} style={{ fontFamily: Y.medium }}>NOPE</Label></Animated.View>
            </Animated.View>
          </GestureDetector>
        </View>
        <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: Y.gutter, paddingTop: 16 }}>
          <Action white label="Pass" onPress={() => fling(false)} style={{ flex: 1, borderWidth: 1, borderColor: Y.outline }} />
          <Action label="I’d wear it" onPress={() => fling(true)} style={{ flex: 1.4 }} />
        </View>
      </>}
  </View>;
}

function Look({ outfit, byId }: { outfit: Outfit; byId: Map<string, Item> }) {
  const pieces = ORDER.map((s) => byId.get(outfit.slots[s] ?? '')).filter(Boolean) as Item[];
  const [hero, ...rest] = pieces;
  return <View style={{ flex: 1, gap: 6 }}>
    <View style={{ flex: 1.3, borderRadius: 24, overflow: 'hidden', backgroundColor: Y.tile }}><Photo item={hero} /></View>
    <View style={{ flex: 1, flexDirection: 'row', gap: 6 }}>{rest.slice(0, 3).map((p) => <View key={p.id} style={{ flex: 1, borderRadius: 20, overflow: 'hidden', backgroundColor: Y.tile }}><Photo item={p} /></View>)}</View>
    <Label size={13} lines={2} style={{ paddingHorizontal: 6, paddingTop: 4 }}>{pieces.map((p) => p.name).join(' + ')}</Label>
  </View>;
}

/** Ten distinct exploratory outfits across a spread of weather. */
function buildDeck(date: string): Outfit[] {
  const s = useStore.getState();
  const fb = Object.values(fallbackWeek());
  const seen = new Set<string>();
  const out: Outfit[] = [];
  for (let k = 0; k < 40 && out.length < ROUNDS; k++) {
    const d = addDays(date, 30 + k);
    const base = s.weather[date] ?? fb[0];
    const weather = { ...base, date: d, feels: base.feels + ((k % 5) - 2) * 4, feelsMin: base.feelsMin + ((k % 5) - 2) * 4, feelsMax: base.feelsMax + ((k % 5) - 2) * 4 };
    const r = spin({ date: d, weather, profile: s.profile, items: s.items, history: s.outfits, taste: s.taste });
    if (!r.ok) return out;
    const h = comboHash(r.outfit.slots);
    if (seen.has(h)) continue;
    seen.add(h);
    out.push(r.outfit);
  }
  return out;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 8 },
  progress: { flexDirection: 'row', gap: 5, paddingHorizontal: 24, paddingTop: 16 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Y.line },
  card: { position: 'absolute', left: Y.gutter, right: Y.gutter, top: 12, bottom: 0, borderRadius: 24, backgroundColor: Y.white, padding: 10, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  under: { transform: [{ scale: 0.95 }, { translateY: 14 }], backgroundColor: Y.surface },
  stamp: { position: 'absolute', top: 24, borderWidth: 3, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: 'rgba(255,255,255,0.85)' },
});
