// Home: today's look on a marigold card, then streak and level tiles,
// pieces that need a turn, and the
// small goals that make coming back worthwhile (streak, missions, level).
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { useLocalDate } from '../../hooks/useLocalDate';
import { useStore } from '../../store/store';
import { useVisibleOutfits } from '../../hooks/useVisibleOutfits';
import { LockedDay } from '../../features/home/LockedDay';
import type { Outfit } from '../../domain/types';
import { addDays, DAY_LONG, dayPeriod, daysBetween, MONTH_LONG, parseYmd, today, weekday } from '../../domain/dates';
import { available, canWear, validSlots } from '../../domain/outfit-actions';
import { rescore, slotOf, spin, streakOf } from '../../domain/engine';
import { bestSwap, matchOutfit } from '../../domain/match';
import { dailyMissions, styleLevel, sweptToday, totalChips, type Mission } from '../../domain/quests';
import { dailySpins, wearReward } from '../../domain/rewards';
import { toUnits } from '../../domain/weather';
import { weekKey } from '../../domain/habit';
import type { Slot } from '../../domain/catalog';
import { cue } from '../../sound/feedback';
import { Action, Arrival, Glyph, Label, Photo } from '../../features/yellow/ui';
import { WearCelebration } from '../../features/yellow/motion';
import { Y } from '../../features/yellow/design';
import { useDock } from '../../features/yellow/dock';
import { Stage } from '../../features/home/Stage';
import { WeekRail } from '../../features/home/WeekRail';
import { Shelf } from '../../features/home/Shelf';
import { Tiles } from '../../features/home/Tiles';
import { Missions } from '../../features/home/Missions';

const REASONS = [
  { kind: 'too_cold', label: 'Too cold for this', bias: 3 },
  { kind: 'too_warm', label: 'Too warm for this', bias: -3 },
  { kind: 'mood', label: 'Not my mood', bias: 0 },
  { kind: 'occasion', label: 'Wrong for today’s plans', bias: 0 },
] as const;

const GREETING = { morning: 'Good morning', midday: 'Good afternoon', evening: 'Good evening', night: 'Up late' } as const;
const SPIN_LIMIT = 3;

export default function Home() {
  const date = useLocalDate();
  return <DailyHome key={date} date={date} />;
}

function DailyHome({ date }: { date: string }) {
  const insets = useSafeAreaInsets();
  const dock = useDock();
  const { height, width } = useWindowDimensions();
  const compact = height < 740 || width < 360;
  const local = parseYmd(date);
  const [celebrating, setCelebrating] = useState<string | null>(null);
  const [selected, setDay] = useState(date);
  const profile = useStore((s) => s.profile);
  const forecast = useStore((s) => s.weather);
  const outfits = useVisibleOutfits(date);
  const streak = streakOf(outfits, date, profile.frozenDays);
  const live = forecast[date]?.source;
  const place = live === 'fallback' ? undefined : live === 'cached' ? 'Saved forecast' : profile.location?.city ?? 'Now';
  useEffect(() => {
    if (celebrating == null) return;
    const timer = setTimeout(() => setCelebrating(null), 1500);
    return () => clearTimeout(timer);
  }, [celebrating]);

  return <View style={styles.screen}>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: Math.max(insets.top + 8, Y.gutter), paddingBottom: dock.clearance }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, compact && { fontSize: 12 }]}>{DAY_LONG[weekday(date)]}, {local.getDate()} {MONTH_LONG[local.getMonth()]}</Text>
          <Text accessibilityRole="header" adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={2} style={[styles.greeting, compact && { fontSize: 30, lineHeight: 34 }]}>{profile.name ? `Hi, ${profile.name}` : GREETING[dayPeriod()]}</Text>
        </View>
        {selected === date && forecast[date] && <View style={{ alignItems: 'flex-end' }}>
          <Label size={24} style={{ fontFamily: Y.medium, lineHeight: 28 }}>{toUnits(forecast[date].tNow, profile.units)}°</Label>
          <Label size={14} color={Y.grey}>{place ?? 'No location'}</Label>
        </View>}
      </View>

      <Arrival delay={30} style={{ marginVertical: compact ? 8 : Y.sectionGap }}>
        <WeekRail today={date} selected={selected} onSelect={(day) => { cue('chip'); setDay(day); }} />
      </Arrival>
      {selected === date
        ? <TodayLook date={date} streak={streak} outfits={outfits} onWear={setCelebrating} />
        : <LockedDay date={selected} weather={forecast[selected]} units={profile.units} onToday={() => setDay(date)} />}
    </ScrollView>
    {selected === date && celebrating != null && <WearCelebration reward={celebrating} />}
  </View>;
}

function TodayLook({ date, streak, outfits, onWear }: { date: string; streak: number; outfits: Outfit[]; onWear: (reward: string) => void }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [detailsFor, setDetailsFor] = useState<string>();
  const items = useStore((s) => s.items);
  const profile = useStore((s) => s.profile);
  const weather = useStore((s) => s.weather[date]);
  const outfit = outfits.find((o) => o.date === date && o.state !== 'rejected');
  const active = items.filter((i) => !i.archived);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const used = dailySpins(profile);
  const left = Math.max(0, SPIN_LIMIT - used);
  const proposed = outfit?.state === 'proposed';
  const worn = outfit?.state === 'worn';

  // Looks saved before the matcher existed are scored on the spot.
  const match = useMemo(() => (outfit ? outfit.match ?? matchOutfit(outfit.slots, byId, profile.vibes) : undefined), [outfit, byId, profile.vibes]);
  const tip = useMemo(
    () => (outfit && proposed ? bestSwap(outfit.slots, outfit.alternatives, byId, profile.vibes, outfit.locks) : null),
    [outfit, proposed, byId, profile.vibes],
  );
  const accessory = outfit?.slots.accessory ? byId.get(outfit.slots.accessory) : undefined;

  const missions = useMemo(() => dailyMissions({ date, items, outfits, pinned: profile.pinnedItem }), [date, items, outfits, profile.pinnedItem]);
  const swept = sweptToday(missions);
  const chips = totalChips(outfits, items, profile);
  const level = styleLevel(chips);

  const [message, setMessage] = useState('');
  const [notToday, setNotToday] = useState(false);
  // Clearing all three missions pays out once per day (the missions card announces it).
  useEffect(() => {
    if (!swept || profile.sweeps?.includes(date)) return;
    useStore.getState().setProfile({ sweeps: [...(profile.sweeps ?? []), date].slice(-400) });
    cue('success');
  }, [swept, date, profile.sweeps]);

  // Recap prompt on Sunday and Monday, once per week.
  const recapWeek = weekKey(addDays(date, weekday(date) === 6 ? 0 : -1));
  const showRecap = (weekday(date) === 6 || weekday(date) === 0) && profile.lastRecapWeek !== weekKey(date) && profile.lastRecapWeek !== recapWeek && outfits.some((o) => o.state === 'worn' && daysBetween(o.date, date) < 7);

  function plan(bias = 0, avoid: string[] = []) {
    if (date !== today()) return false;
    if (!weather) { setMessage('No forecast for that day yet.'); return false; }
    const state = useStore.getState();
    const pin = profile.pinnedItem?.date === date ? active.find((i) => i.id === profile.pinnedItem?.id && available(i, date)) : undefined;
    const result = spin({ date, weather, profile: state.profile, items: state.items, history: state.outfits, taste: state.taste, bias, avoid: avoid.filter((id) => !Object.values(outfit?.locks ?? {}).includes(id)), locks: { ...outfit?.locks, ...(pin ? { [slotOf(pin)]: pin.id } : {}) } });
    if (!result.ok) { setMessage(`Add ${result.missing.join(', ').replaceAll('_', ' ')} to complete your closet.`); return false; }
    state.saveOutfit(result.outfit);
    setMessage('');
    cue('land');
    return true;
  }

  /** Swap one piece: the next ranked alternative, or a specific one from the swap tip. */
  function swap(slot: Slot, id?: string) {
    if (!outfit || !proposed || !weather || outfit.locks?.[slot]) return;
    const state = useStore.getState();
    const alts = (outfit.alternatives[slot] ?? []).filter((x) => x !== outfit.slots[slot] && validSlots({ ...outfit.slots, [slot]: x }, state.items, date));
    if (!alts.length) { cue('negative'); setMessage(`That’s your only ${slot.replace('_', ' ')} for this weather.`); return; }
    const next = id && alts.includes(id) ? id : alts[0];
    const slotsNext = { ...outfit.slots, [slot]: next };
    const r = rescore({ date, weather, profile: state.profile, items: state.items, history: state.outfits, taste: state.taste }, slotsNext);
    // Rotate the list so repeated taps cycle through every option.
    const alternatives = { ...outfit.alternatives, [slot]: [...alts.filter((x) => x !== next), outfit.slots[slot]!] };
    const updated = { ...outfit, slots: slotsNext, features: r.x, reason: r.reason, notes: r.notes, match: r.match, alternatives };
    state.saveOutfit(updated);
    state.learnSwap(updated);
    setMessage('');
    cue('flip');
  }

  function togglePin(slot: Slot) {
    if (!outfit || !proposed || !outfit.slots[slot]) return;
    const locks = { ...outfit.locks };
    if (locks[slot]) delete locks[slot];
    else locks[slot] = outfit.slots[slot];
    useStore.getState().saveOutfit({ ...outfit, locks });
    cue('toggle');
  }

  function reject(kind: (typeof REASONS)[number]['kind'], bias: number) {
    if (!outfit) return;
    const prev = Object.values(outfit.slots).filter(Boolean) as string[];
    useStore.getState().rejectOutfit(outfit.id, kind);
    setNotToday(false);
    // Swap the whole look; keep shoes allowed when it's only a temperature miss.
    if (!plan(bias, kind === 'mood' || kind === 'occasion' ? prev : [])) useStore.getState().saveOutfit({ ...outfit, state: 'proposed' });
  }

  function wear() {
    const state = useStore.getState();
    if (!canWear(outfit, state.outfits, state.items, date)) { setMessage('This look changed. Reveal a fresh one with clean, available pieces.'); return; }
    state.wearOutfit(outfit.id);
    const after = useStore.getState();
    const logged = after.outfits.find((o) => o.id === outfit.id);
    onWear(logged ? wearReward(logged, after.outfits, after.items).label : '');
    setMessage('');
  }

  function openMission(m: Mission) {
    cue('chip');
    if (m.id === 'add') router.push('/add');
    else if (m.id === 'pin') router.push('/(tabs)/closet');
    else if (m.id === 'ghost' && m.itemId) router.push(`/item/${m.itemId}`);
    else if (m.id === 'wear' && !outfit && active.length) router.push('/unlock');
    else if (m.id === 'match') setMessage(outfit ? 'Tap a piece to swap it and watch the score.' : 'Reveal today’s look first.');
  }

  const inLook = new Set(Object.values(outfit?.slots ?? {}));
  // Longest-waiting pieces first, one from each category before a second of any.
  const seen: Record<string, number> = {};
  const waiting = active.filter((i) => !inLook.has(i.id))
    .sort((a, b) => a.wearCount - b.wearCount || (a.lastWorn ?? '').localeCompare(b.lastWorn ?? ''))
    .map((item) => ({ item, turn: (seen[item.category] = (seen[item.category] ?? 0) + 1) }))
    .sort((a, b) => a.turn - b.turn).slice(0, 8).map(({ item }) => item);
  const monday = addDays(date, -weekday(date));
  const week = Array.from({ length: 7 }, (_, k) => outfits.some((o) => o.state === 'worn' && o.date === addDays(monday, k)));
  const tipName = tip ? byId.get(tip.id)?.name.toLowerCase() ?? tip.slot : '';

  const detailsOpen = !!outfit && detailsFor === outfit.id;

  function lookAction() {
    if (!active.length) return { label: 'Add your first pieces', onPress: () => router.push('/add') };
    if (outfit) return { label: 'Wear this look', onPress: wear };
    return { label: left ? 'Reveal today’s look' : 'More reveals tomorrow', disabled: left === 0, onPress: () => router.push('/unlock') };
  }

  const details = match && outfit ? <Arrival style={styles.notesBody}>
    <Label size={16} style={{ lineHeight: 22 }}>{outfit.reason || match.headline}</Label>
    <Label size={14} color={Y.grey}>{match.harmony}</Label>
    {match.cautions.map((c) => <Label key={c} size={14} color={Y.flameDeep}>{c}</Label>)}
    {match.highlights.map((h) => <View key={h} style={styles.noteRow}><Glyph name="check" size={14} color={Y.mint} /><Label size={14} style={{ flex: 1 }}>{h}</Label></View>)}
    {accessory && <Pressable onPress={() => router.push(`/item/${accessory.id}`)} accessibilityRole="button" style={styles.noteRow}><View style={styles.chipPhoto}><Photo item={accessory} /></View><Label size={14}>Also wear the {accessory.name}</Label></Pressable>}
    {tip && <Pressable accessibilityRole="button" onPress={() => swap(tip.slot, tip.id)} style={styles.tip}><Glyph name="swap" size={17} /><Label size={14} style={{ flex: 1 }}>Swap in the {tipName} for a {tip.score} match</Label><Glyph name="arrow" size={16} /></Pressable>}
    {proposed && <Label size={14} color={Y.grey}>Tap a piece to swap it. Hold a piece to keep it.</Label>}
  </Arrival> : null;

  return <>
    <Arrival delay={65}>
      <Stage outfit={outfit} match={match} items={items} editable={!!proposed}
        onSwap={swap} onPin={togglePin} onOpen={(item) => router.push(`/item/${item.id}`)}
        detailsOpen={detailsOpen} onDetails={() => { cue('chip'); setDetailsFor(detailsOpen ? undefined : outfit?.id); }} details={details}>
        {worn ? <Pressable accessibilityRole="button" accessibilityLabel="Worn today. See your streak" onPress={() => router.push('/(tabs)/diary')} style={({ pressed }) => [styles.worn, pressed && styles.pressed]}>
          <Glyph name="check" size={18} color={Y.mint} /><Label size={16} color={Y.mint} style={{ fontFamily: Y.medium }}>Worn today</Label>
        </Pressable> : <Action {...lookAction()} />}
      </Stage>
    </Arrival>

    <View style={styles.below}>
      {message ? <View accessibilityLiveRegion="polite" style={styles.message}><Label size={14}>{message}</Label></View> : null}
      {!active.length ? <Label size={14} color={Y.grey}>Add a top, a bottom and shoes to get your first look.</Label>
        : proposed ? <View style={styles.links}>
          <Pressable accessibilityRole="button" onPress={() => { cue('sheet'); setNotToday(true); }} style={({ pressed }) => [styles.link, pressed && styles.pressed]}><Label size={14} color={Y.grey}>Not today</Label></Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: left === 0 }} disabled={left === 0} onPress={() => router.push('/unlock')} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
            <Glyph name="swap" size={16} color={Y.grey} /><Label size={14} color={Y.grey}>{left ? `New look · ${left} left` : 'More reveals tomorrow'}</Label>
          </Pressable>
        </View> : null}

      {active.length > 0 && <Tiles streak={streak} week={week} level={level} chips={chips} onStreak={() => router.push('/(tabs)/diary')} onLevel={() => router.push('/(tabs)/me')} />}
    </View>
    {waiting.length > 2 && <View style={styles.shelf}><Shelf items={waiting} onOpen={(item) => router.push(`/item/${item.id}`)} /></View>}
    <View style={styles.below}>
      {active.length > 0 && <Missions missions={missions} swept={swept} onMission={openMission} />}
      {showRecap && <Pressable onPress={() => router.push('/recap')} accessibilityRole="button" style={({ pressed }) => [styles.recap, pressed && styles.pressed]}><Glyph name="calendar" size={19} /><Label size={15} style={{ flex: 1 }}>Your weekly recap is ready</Label><Glyph name="arrow" size={17} /></Pressable>}
    </View>

    <Modal visible={notToday} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={() => setNotToday(false)}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(23,19,14,0.5)' }} onPress={() => setNotToday(false)} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 18 }]}>
        <Label size={34} style={{ fontFamily: Y.serifItalic, lineHeight: 38 }}>Not today?</Label>
        <Label size={14} color={Y.grey} style={{ marginBottom: 6 }}>Tell us why and we’ll find another. It also teaches your next looks.</Label>
        {REASONS.map((r) => <Action key={r.kind} white label={r.label} onPress={() => reject(r.kind, r.bias)} style={{ backgroundColor: Y.surface }} />)}
        <Action label="Something’s in the wash" onPress={() => { setNotToday(false); if (outfit) { const id = outfit.slots.top ?? outfit.slots.one_piece; if (id) router.push(`/item/${id}`); } }} />
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Y.white },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: Y.gutter },
  eyebrow: { fontFamily: Y.font, fontSize: 15, color: Y.grey },
  greeting: { fontFamily: Y.serif, fontSize: 38, lineHeight: 42, color: Y.ink },
  pressed: { opacity: 0.6 },
  below: { marginHorizontal: Y.gutter, marginTop: Y.sectionGap, gap: Y.sectionGap },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  link: { minHeight: 48, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 },
  worn: { minHeight: 52, borderRadius: 28, backgroundColor: Y.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  shelf: { marginTop: 24, marginBottom: 12 },
  notesBody: { gap: 10 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chipPhoto: { width: 32, height: 36, borderRadius: 6, overflow: 'hidden' },
  tip: { minHeight: 48, padding: 10, borderRadius: 12, backgroundColor: Y.sunSoft, flexDirection: 'row', alignItems: 'center', gap: 8 },
  message: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14, backgroundColor: Y.sunSoft },
  recap: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderColor: Y.line, borderTopWidth: 1 },
  sheet: { backgroundColor: Y.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, gap: 8 },
});
