// Me: profile header, closet insights (spec §4.9) and the doors to recap, the
// taste game and preferences (§4.10).
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store/store';
import { useVisibleOutfits } from '../../hooks/useVisibleOutfits';
import { useLocalDate } from '../../hooks/useLocalDate';
import { coverage, ghosts, streakOf } from '../../domain/engine';
import { BadgePin } from '../../features/yellow/BadgePin';
import { BADGES } from '../../domain/habit';
import { COLOR } from '../../domain/catalog';
import { daysBetween, MONTH_LONG, parseYmd } from '../../domain/dates';
import { Illustration, Arrival, Avatar, Header, IconButton, Label, Photo, Row } from '../../features/yellow/ui';
import { Y } from '../../features/yellow/design';
import { useDock } from '../../features/yellow/dock';

export default function Me() {
  const insets = useSafeAreaInsets();
  const dock = useDock();
  const date = useLocalDate();
  const outfits = useVisibleOutfits(date);
  const items = useStore((s) => s.items);
  const profile = useStore((s) => s.profile);
  const active = items.filter((i) => !i.archived);
  const streak = streakOf(outfits, date, profile.frozenDays);
  const cover = coverage(items, outfits, date);
  const ghostList = ghosts(active, date);
  const ranked = [...active].sort((a, b) => b.wearCount - a.wearCount);
  const most = ranked.slice(0, 3).filter((i) => i.wearCount > 0);
  const least = [...active].sort((a, b) => a.wearCount - b.wearCount || (a.lastWorn ?? '').localeCompare(b.lastWorn ?? '')).slice(0, 3);
  const month = date.slice(0, 7);
  const palette = useMemo(() => {
    const byId = new Map(items.map((i) => [i.id, i]));
    const counts = new Map<string, number>();
    outfits.filter((o) => o.state === 'worn' && o.date.startsWith(month)).forEach((o) =>
      Object.values(o.slots).forEach((id) => { const c = id && byId.get(id)?.colors[0]; if (c) counts.set(c, (counts.get(c) ?? 0) + 1); }));
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, n]) => ({ id: c, hex: COLOR[c]?.hex ?? Y.grey, label: COLOR[c]?.label ?? c, share: n / Math.max(1, total) }));
  }, [items, outfits, month]);
  const worn = outfits.filter((o) => o.state === 'worn').length;
  const badges = profile.badges ?? {};

  return <ScrollView style={{ flex: 1, backgroundColor: Y.white }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: Math.max(insets.top + 8, Y.gutter), paddingBottom: dock.clearance }}>
    <Header title={profile.name || 'You'} subtitle={profile.vibes.length ? profile.vibes.join(' · ') : 'Your closet'}>
      <IconButton glyph="settings" label="Preferences" onPress={() => router.push('/settings')} />
    </Header>

    <Arrival style={styles.hero}>
      <Avatar name={profile.name} size={60} />
      <Stat label="Streak" value={`${streak}`} />
      <Stat label="Worn" value={`${worn}`} />
      <Stat label="Pieces" value={`${active.length}`} />
    </Arrival>

    <View style={{ paddingHorizontal: Y.gutter, gap: Y.sectionGap }}>
      <Arrival delay={80} style={[styles.card, { backgroundColor: Y.ink }]}>
        <Label size={17} color={Y.white} style={{ fontFamily: Y.medium }}>Closet coverage</Label>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 6 }}><Label size={44} color={Y.yellow} style={{ lineHeight: 48 }}>{cover}%</Label><Label size={14} color={Y.greyOnInk}>worn in the last 30 days</Label></View>
        <View style={styles.bar}><View style={{ width: `${cover}%`, height: 6, borderRadius: 3, backgroundColor: Y.yellow }} /></View>
      </Arrival>

      <Arrival delay={110} style={[styles.card, { paddingVertical: 4 }]}>
        <Row label="Weekly recap" onPress={() => router.push('/recap')} />
        <View style={styles.sep} />
        <Row label="Would you wear it?" value={profile.tasteGameDone ? 'Play again' : 'Start'} onPress={() => router.push('/taste')} />
      </Arrival>

      <Arrival delay={140} style={styles.card}>
        <Label size={17} style={{ fontFamily: Y.medium }}>Your colours in {MONTH_LONG[parseYmd(date).getMonth()]}</Label>
        {!palette.length && <Illustration name="profile" size={76} />}
        {palette.length ? <>
          <View style={styles.palette}>{palette.map((p) => <View key={p.id} style={{ flex: p.share, backgroundColor: p.hex }} />)}</View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>{palette.map((p) => <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.hex, borderWidth: 1, borderColor: Y.line }} /><Label size={12}>{p.label} {Math.round(p.share * 100)}%</Label></View>)}</View>
        </> : <Label size={14} color={Y.grey} style={{ marginTop: 8 }}>Wear a few outfits this month to see your colours.</Label>}
      </Arrival>

      <Arrival delay={200}><Shelf title="Most worn" items={most} caption={(i) => `${i.wearCount}×`} empty="Nothing worn yet." /></Arrival>
      <Arrival delay={240}><Shelf title="Least worn" items={least} caption={(i) => i.wearCount ? `${i.wearCount}×` : 'Never'} empty="Add clothes to see this." /></Arrival>
      <Arrival delay={280}><Shelf title={`Ghosts · ${ghostList.length}`} items={ghostList.slice(0, 6)} caption={(i) => `${daysBetween(i.lastWorn ?? i.createdAt.slice(0, 10), date)} days`} empty="No ghosts. Everything gets worn." /></Arrival>

      <Arrival delay={320} style={styles.card}>
        <Label size={17} style={{ fontFamily: Y.medium }}>Badges · {Object.keys(badges).length} / {BADGES.length}</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>{BADGES.map((b) => {
          const got = !!badges[b.code];
          return <View key={b.code} accessibilityLabel={`${b.label}${got ? ', earned' : ', locked'}. ${b.hint}`} style={[styles.badge, got && { backgroundColor: Y.sunSoft }]}><BadgePin code={b.code} earned={got} /><Label size={12} style={{ fontFamily: Y.medium }}>{b.label}</Label><Label size={12} color={got ? Y.ink : Y.grey}>{b.hint}</Label></View>;
        })}</View>
      </Arrival>

      <Label size={14} color={Y.grey} style={{ textAlign: 'center', marginTop: 4 }}>Your wardrobe is stored on this device.</Label>
    </View>
  </ScrollView>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return <View style={{ flex: 1, alignItems: 'center' }}><Label size={24} style={{ fontFamily: Y.medium }}>{value}</Label><Label size={13} color={Y.grey}>{label}</Label></View>;
}

function Shelf({ title, items, caption, empty }: { title: string; items: import('../../domain/types').Item[]; caption: (i: import('../../domain/types').Item) => string; empty: string }) {
  return <View style={styles.card}>
    <Label size={17} style={{ fontFamily: Y.medium }}>{title}</Label>
    {items.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
      {items.map((i) => <Pressable key={i.id} accessibilityLabel={`${i.name}, ${caption(i)}`} onPress={() => router.push(`/item/${i.id}`)} accessibilityRole="button" style={({ pressed }) => [styles.thumb, pressed && { opacity: 0.6 }]}><Photo item={i} /><View style={styles.tag}><Label size={12} style={{ fontFamily: Y.medium }}>{caption(i)}</Label></View></Pressable>)}
    </ScrollView> : <Label size={14} color={Y.grey} style={{ marginTop: 8 }}>{empty}</Label>}
  </View>;
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', margin: Y.gutter, marginBottom: Y.sectionGap, padding: 12, borderRadius: Y.cardRadius, backgroundColor: Y.surface },
  card: { borderRadius: Y.cardRadius, backgroundColor: Y.surface, padding: Y.gutter },
  bar: { height: 6, borderRadius: 3, backgroundColor: Y.inkLine, marginTop: 12, overflow: 'hidden' },
  palette: { flexDirection: 'row', height: 34, borderRadius: 17, overflow: 'hidden', marginTop: 10, borderWidth: 1, borderColor: Y.line },
  thumb: { width: 92, height: 112, borderRadius: 20, overflow: 'hidden', backgroundColor: Y.tile },
  tag: { position: 'absolute', left: 6, bottom: 6, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: Y.white, justifyContent: 'center' },
  badge: { width: '48%', flexGrow: 1, padding: 12, borderRadius: 18, backgroundColor: Y.white, gap: 2 },
  sep: { height: 1, backgroundColor: Y.line },
});
