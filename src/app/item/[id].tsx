import { useState } from 'react';
import { TagEditor } from '../../features/closet/TagEditor';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store/store';
import { CATEGORY, COLOR } from '../../domain/catalog';
import { addDays, daysBetween, stampDate, today } from '../../domain/dates';
import { slotOf } from '../../domain/engine';
import { bestPartners } from '../../domain/match';
import { cue } from '../../sound/feedback';
import { Illustration, Action, Arrival, Glyph, IconButton, Label, Photo, Switch } from '../../features/yellow/ui';
import { Y } from '../../features/yellow/design';

export default function ItemDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useStore((s) => s.items.find((i) => i.id === id));
  const profile = useStore((s) => s.profile);
  const update = useStore((s) => s.updateItem);
  const removeItem = useStore((s) => s.removeItem);
  const items = useStore((s) => s.items);
  const setProfile = useStore((s) => s.setProfile);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [editing, setEditing] = useState(false);
  if (!item) return <View style={{ flex: 1, backgroundColor: Y.surface, justifyContent: 'center', padding: 24, gap: 20 }}><Illustration name="closet" /><Label size={24}>This piece is no longer in your closet.</Label><Action label="Back to closet" onPress={() => router.replace('/(tabs)/closet')} /></View>;
  const tomorrow = addDays(today(), 1);
  const pinned = profile.pinnedItem?.id === item.id && profile.pinnedItem?.date === tomorrow;
  const warmth = item.warmth <= 2 ? 1 : item.warmth <= 3 ? 3 : 5;
  const ranges: Record<number, string> = { 1: '18° – 28°', 3: '9° – 18°', 5: '0° – 12°' };
  const desc = item.referencePhoto === 'bomber' || /bomber/i.test(item.name) ? 'Light layer for cool evenings. Pairs best with black jeans and white tees.' : `${COLOR[item.colors[0]]?.label ?? ''} ${CATEGORY[item.category]?.label ?? 'piece'} · ${item.style}. ${warmth === 5 ? 'A warm choice for colder days.' : warmth === 3 ? 'An easy layer for cool evenings.' : 'A light choice for warmer days.'}`;
  const inWash = !!item.laundryUntil && item.laundryUntil > today();
  const pairable = items.filter((o) => o.id !== item.id && !o.archived && slotOf(o) !== slotOf(item));
  const togglePair = (otherId: string) => {
    const on = !item.neverPairWith.includes(otherId);
    const other = items.find((o) => o.id === otherId);
    update(item.id, { neverPairWith: on ? [...item.neverPairWith, otherId] : item.neverPairWith.filter((x) => x !== otherId) });
    if (other) update(otherId, { neverPairWith: on ? [...new Set([...other.neverPairWith, item.id])] : other.neverPairWith.filter((x) => x !== item.id) });
    cue(on ? 'pop' : 'chip');
  };
  const remove = () => Alert.alert(`Delete ${item.name}?`, 'It will be removed from your closet. Past outfits keep their history.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { removeItem(item.id); cue('negative'); router.replace('/(tabs)/closet'); } },
  ]);
  const inWashTomorrow = !!item.laundryUntil && item.laundryUntil > tomorrow;
  const partners = bestPartners(item, items, 8);
  const elapsed = item.lastWorn ? daysBetween(item.lastWorn, today()) : -1;
  const lastWorn = elapsed < 0 ? 'Not yet worn' : elapsed === 0 ? 'Today' : elapsed === 1 ? 'Yesterday' : `${elapsed} days ago`;
  return <ScrollView style={{ flex: 1, backgroundColor: Y.surface }} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }} showsVerticalScrollIndicator={false}>
    <View style={[styles.hero, { height: Math.min(420, height * 0.44) }]}>
      <Photo item={item} />
      <IconButton glyph="back" size={18} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/closet'))} style={[styles.back, { top: Math.max(insets.top + 8, Y.gutter) }]} />
      <IconButton glyph="heart" label="Favourite" selected={!!item.favourite} fill={item.favourite ? Y.ink : 'none'} onPress={() => { cue('pop'); update(item.id, { favourite: !item.favourite }); }} style={[styles.heart, { top: Math.max(insets.top + 8, Y.gutter) }, item.favourite && { backgroundColor: Y.yellow }]} />
    </View>
    <View style={styles.body}>
      <Arrival delay={40} style={styles.card}>
        <Label size={32} style={{ fontFamily: Y.serif, lineHeight: 36 }}>{item.name}</Label>
        <Label size={15} color={Y.grey} style={{ lineHeight: 21, marginTop: 4 }}>{desc}</Label>
        <View style={{ height: 1, backgroundColor: Y.line, marginVertical: 12 }} />
        <View style={styles.row}><Label size={14} color={Y.grey}>Last worn</Label><Label size={14}>{lastWorn}</Label></View>
        <View style={[styles.row, { marginTop: 4 }]}><Label size={14} color={Y.grey}>Best for</Label><Label size={14}>{ranges[warmth]}</Label></View>
      </Arrival>
      <Arrival delay={100} style={styles.card}>
        <View style={styles.row}><View><Label size={13} color={Y.grey} style={styles.tracking}>Times worn</Label><Label size={30} style={{ lineHeight: 34 }}>{item.wearCount}</Label></View><View accessibilityLabel={`Colours ${item.colors.join(', ')}`} style={{ flexDirection: 'row', gap: 6 }}>{item.colors.slice(0, 3).map((c) => COLOR[c]?.hex ?? Y.ink).map((c, i) => <View key={i} style={{ width: 24, height: 24, borderRadius: 12, borderColor: Y.line, borderWidth: 1, backgroundColor: c }} />)}</View></View>
        <View style={[styles.row, { alignItems: 'center', marginTop: 8 }]}><Label size={13} color={Y.grey} style={styles.tracking}>Warmth</Label><View accessibilityRole="radiogroup" accessibilityLabel="Warmth" style={{ flexDirection: 'row', gap: 4 }}>{[{ label: 'Light', value: 1 }, { label: 'Medium', value: 3 }, { label: 'Heavy', value: 5 }].map((w) => <Pressable key={w.label} accessibilityRole="radio" accessibilityLabel={w.value === 1 ? 'Low warmth' : w.value === 3 ? 'Medium warmth' : 'High warmth'} accessibilityState={{ checked: warmth === w.value }} onPress={() => { cue('chip'); update(item.id, { warmth: w.value }); }} style={[styles.warmth, { backgroundColor: warmth === w.value ? Y.yellow : Y.surface }]}><Label size={13}>{w.label}</Label></Pressable>)}</View></View>
      </Arrival>
      <Arrival delay={215} style={styles.card}>
        <Label size={13} color={Y.grey} style={styles.tracking}>Pairs best with</Label>
        {partners.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
          {partners.map(({ item: other, score }) => <Pressable key={other.id} accessibilityRole="button" accessibilityLabel={`${other.name}, ${score} match`} onPress={() => router.push(`/item/${other.id}`)} style={styles.pair}><Photo item={other} /><View style={styles.pairScore}><Label size={12} style={{ fontFamily: Y.medium }}>{score}</Label></View></Pressable>)}
        </ScrollView> : <Label size={13} color={Y.grey} style={{ marginTop: 6 }}>Add more pieces to see what this goes with.</Label>}
      </Arrival>
      <Arrival delay={230} style={styles.card}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: editing }} onPress={() => { cue('sheet'); setEditing((v) => !v); }} style={({ pressed }) => ({ minHeight: 48, marginVertical: editing ? 0 : -12, flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.6 : 1 })}><Label size={16} style={{ flex: 1, fontFamily: Y.medium }}>Edit details</Label><View style={{ transform: [{ rotate: editing ? '90deg' : '-90deg' }] }}><Glyph name="back" size={15} /></View></Pressable>
        {editing && <><Label size={13} color={Y.grey}>Name</Label><TextInput accessibilityLabel="Piece name" value={item.name} onChangeText={(name) => update(item.id, { name })} onEndEditing={() => { if (!item.name.trim()) update(item.id, { name: CATEGORY[item.category]?.label ?? 'New piece' }); }} style={{ fontFamily: Y.font, color: Y.ink, fontSize: 19, paddingVertical: 12 }} /><TagEditor tags={item} onChange={(patch) => update(item.id, patch)} /><Label size={12} color={Y.grey}>Changes save automatically.</Label></>}
      </Arrival>
      <Arrival delay={250} style={styles.card}>
        <View style={[styles.row, { alignItems: 'center', minHeight: 48 }]}>
          <View><Label size={13} color={Y.grey} style={styles.tracking}>Laundry</Label><Label size={14}>{inWash ? `In the wash · back ${stampDate(item.laundryUntil!)}` : 'Clean and ready'}</Label></View>
          <Switch label="In the wash" value={inWash} onChange={(v) => update(item.id, { laundryUntil: v ? addDays(today(), 3) : undefined })} />
        </View>
        <View style={{ height: 1, backgroundColor: Y.line, marginVertical: 12 }} />
        {inWash && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>{[1, 2, 3, 7].map((days) => <Pressable key={days} accessibilityRole="button" accessibilityLabel={`Ready in ${days} days`} onPress={() => { update(item.id, { laundryUntil: addDays(today(), days) }); cue('chip'); }} style={{ borderRadius: 16, minHeight: 44, justifyContent: 'center', padding: 10, backgroundColor: item.laundryUntil === addDays(today(), days) ? Y.yellow : Y.surface }}><Label>{days} {days === 1 ? 'day' : 'days'}</Label></Pressable>)}</View>}
        <Label size={13} color={Y.grey} style={styles.tracking}>Never pair with</Label>
        {pairable.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
          {pairable.map((other) => { const blocked = item.neverPairWith.includes(other.id); return <Pressable key={other.id} accessibilityRole="checkbox" accessibilityLabel={`Never pair with ${other.name}`} accessibilityState={{ checked: blocked }} onPress={() => togglePair(other.id)} style={[styles.pair, blocked && { borderColor: Y.ink }]}><Photo item={other} grey={blocked} />{blocked && <View style={styles.pairX}><Glyph name="close" size={16} color={Y.white} /></View>}</Pressable>; })}
        </ScrollView> : <Label size={13} color={Y.grey} style={{ marginTop: 6 }}>Add more pieces to set clashes.</Label>}
      </Arrival>
      <Arrival delay={300}><Action label={pinned ? 'Pinned for tomorrow' : inWashTomorrow ? 'In the wash tomorrow' : 'Pin for tomorrow'} icon={!pinned && !inWashTomorrow ? <Glyph name="plus" color={Y.white} size={18} /> : undefined} disabled={inWashTomorrow} onPress={() => { setProfile({ pinnedItem: pinned ? undefined : { id: item.id, date: tomorrow } }); cue(pinned ? 'chip' : 'success'); }} /></Arrival>
      <Arrival delay={340} style={{ flexDirection: 'row', gap: 10 }}>
        <Action white label={item.archived ? 'Restore' : 'Archive'} onPress={() => { update(item.id, { archived: !item.archived }); cue('chip'); }} style={{ flex: 1 }} />
        <Action white label="Delete" onPress={remove} style={{ flex: 1 }} />
      </Arrival>
    </View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  hero: { backgroundColor: Y.white, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }, back: { position: 'absolute', left: Y.gutter },
  heart: { position: 'absolute', right: Y.gutter },
  body: { paddingHorizontal: Y.gutter, paddingTop: 16, gap: Y.sectionGap }, card: { borderRadius: Y.cardRadius, backgroundColor: Y.white, padding: 16 }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }, tracking: { fontFamily: Y.medium }, pair: { width: 64, height: 76, borderRadius: 16, overflow: 'hidden', backgroundColor: Y.tile, borderWidth: 2, borderColor: 'transparent' }, pairScore: { position: 'absolute', left: 4, bottom: 4, minWidth: 28, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: Y.yellow, alignItems: 'center', justifyContent: 'center' }, pairX: { position: 'absolute', right: 4, top: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: Y.ink, alignItems: 'center', justifyContent: 'center' }, warmth: { minWidth: 48, paddingHorizontal: 12, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
