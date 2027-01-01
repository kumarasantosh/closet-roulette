import { useLocalDate } from '../../hooks/useLocalDate';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store/store';
import { ghosts } from '../../domain/engine';
import { CATEGORY } from '../../domain/catalog';
import { daysBetween } from '../../domain/dates';
import { searchItems } from '../../domain/search';
import type { Item } from '../../domain/types';
import { cue } from '../../sound/feedback';
import { Illustration, Action, Glyph, Header, IconButton, Label, Photo, Pill, photoFor } from '../../features/yellow/ui';
import { Y } from '../../features/yellow/design';
import { useDock } from '../../features/yellow/dock';

import { SelectionRail } from '../../features/yellow/SelectionRail';

const TABS = ['All', 'Worn', 'Ghosts'] as const;
const CATEGORIES = [['all', 'All'], ['top', 'Tops'], ['bottom', 'Bottoms'], ['layer', 'Layers'], ['shoes', 'Shoes'], ['one_piece', 'Dresses'], ['accessory', 'Extras']];
const STATUSES = [['ready', 'All active'], ['laundry', 'In the wash'], ['archived', 'Archived']];
const itemKey = (item: Item) => item.id;

export default function Closet() {
  const insets = useSafeAreaInsets();
  const dock = useDock();
  const items = useStore((s) => s.items);
  const updateItem = useStore((s) => s.updateItem);
  const [tab, setTab] = useState<(typeof TABS)[number]>('All');
  const reduced = useReducedMotion();
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('ready');
  const active = useMemo(() => items.filter((i) => !i.archived), [items]);
  const t = useLocalDate();
  const worn = active.filter((i) => i.lastWorn && daysBetween(i.lastWorn, t) < 30);
  const ghostIds = useMemo(() => new Set(ghosts(items.filter((i) => !i.archived), t).map((i) => i.id)), [items, t]);
  const shown = useMemo(() => {
    // Photographic variants keep the original tile order.
    const order = ['tee', 'bomber', 'shirt', 'leather', 'graphic', 'jeans', 'coat', 'sneakers'];
    const rank = (item: Item) => {
      const key = photoFor(item);
      const index = order.indexOf(key === 'oxford' ? 'shirt' : key === 'whiteSneakers' ? 'sneakers' : key ?? '');
      return index < 0 ? 99 : index;
    };
    let list = items.filter((i) => status === 'archived' ? i.archived : !i.archived && (status !== 'laundry' || !!i.laundryUntil && i.laundryUntil > t)).sort((a, b) => rank(a) - rank(b));
    if (tab === 'Worn') list = list.filter((i) => i.lastWorn && daysBetween(i.lastWorn, t) < 30);
    if (tab === 'Ghosts') list = list.filter((i) => ghostIds.has(i.id));
    if (category !== 'all') list = list.filter((i) => CATEGORY[i.category]?.slot === category);
    if (!query.trim()) return list;
    return searchItems(list, query);
  }, [items, status, category, query, tab, ghostIds, t]);

  const narrowed = category !== 'all' || status !== 'ready';
  const filtered = !!query.trim() || narrowed;
  function resetFilters() {
    setQuery(''); setCategory('all'); setTab('All'); setStatus('ready');
  }
  const renderCell = useCallback(({ item }: ListRenderItemInfo<Item>) => (
    <ClosetTile item={item} isGhost={ghostIds.has(item.id)}
      laundry={!!item.laundryUntil && item.laundryUntil > t} onUpdate={updateItem} />
  ), [ghostIds, t, updateItem]);

  return <View style={styles.screen}>
    <FlashList data={shown} numColumns={2}
      keyExtractor={itemKey} renderItem={renderCell} maintainVisibleContentPosition={{ disabled: true }}
      showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingTop: Math.max(insets.top + 8, Y.gutter), paddingBottom: dock.clearance, paddingHorizontal: 10 }}
      ListHeaderComponent={<View style={styles.header}>
        <Header title="My closet" subtitle={`${active.length} pieces · ${worn.length} worn in 30 days`} />
        <View style={styles.find}>
          <View style={{ flex: 1 }}>
            <TextInput accessibilityLabel="Search closet" placeholder="Search your clothes" placeholderTextColor={Y.grey} value={query} onChangeText={setQuery}
              autoCorrect={false} returnKeyType="search" style={styles.input} />
            {query ? <IconButton glyph="close" size={16} label="Clear search" onPress={() => setQuery('')} style={styles.clear} /> : null}
          </View>
          <IconButton glyph="filter" label={narrowed ? 'Filters, active' : 'Filters'} onPress={() => { cue('sheet'); setFilterOpen(true); }} style={narrowed && { backgroundColor: Y.yellow }} />
        </View>
        <View style={styles.tabsFrame}>
          <SelectionRail count={TABS.length} index={TABS.indexOf(tab)} color={Y.white} radius={12}>
            {TABS.map((name) => <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: tab === name }}
              onPress={() => { cue('chip'); setTab(name); }} style={({ pressed }) => [styles.tab, pressed && { opacity: 0.65 }]}>
              <Label size={14} color={tab === name ? Y.ink : Y.grey} style={{ fontFamily: tab === name ? Y.medium : Y.font }}>{name}</Label>
            </Pressable>)}
          </SelectionRail>
        </View>
      </View>}
      ListEmptyComponent={<View style={styles.empty}>
        <Illustration name={active.length || filtered || tab !== 'All' ? 'search' : 'closet'} size={136} />
        <Label size={26} style={{ fontFamily: Y.serif }}>{active.length || filtered || tab !== 'All' ? 'No pieces match this view.' : 'Your closet is ready to fill.'}</Label>
        {active.length || filtered || tab !== 'All' ? <Action label="Reset filters" onPress={resetFilters} /> :
          <Action arrow accent label="Add your first pieces" onPress={() => router.push('/add')} />}
      </View>}
    />
    <Modal visible={filterOpen} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={() => setFilterOpen(false)}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setFilterOpen(false)} accessibilityLabel="Close filters" />
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 18, gap: 14 }}>
            <View style={styles.sheetHead}>
              <Label size={30} style={{ fontFamily: Y.serif, flex: 1 }}>Filter your closet</Label>
              <IconButton glyph="close" size={18} label="Close" onPress={() => setFilterOpen(false)} />
            </View>
            <Label size={14} style={{ fontFamily: Y.medium }}>Category</Label>
            <View style={styles.options}>{CATEGORIES.map(([value, label]) => <Pill key={value} label={label} selected={category === value} onPress={() => setCategory(value)} />)}</View>
            <Label size={14} style={{ fontFamily: Y.medium }}>Status</Label>
            <View style={styles.options}>{STATUSES.map(([value, label]) => <Pill key={value} label={label} selected={status === value} onPress={() => setStatus(value)} />)}</View>
            <Action accent arrow label={`Show ${shown.length} ${shown.length === 1 ? 'piece' : 'pieces'}`} onPress={() => setFilterOpen(false)} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
}

const ClosetTile = memo(function ClosetTile({ item, isGhost, laundry, onUpdate }: {
  item: Item; isGhost: boolean; laundry: boolean; onUpdate: (id: string, patch: Partial<Item>) => void;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  function favourite() {
    cue('pop');
    if (!reduced) scale.set(withSequence(withTiming(1.23, { duration: 90 }), withSpring(1, { damping: 12, stiffness: 300 })));
    onUpdate(item.id, { favourite: !item.favourite });
  }
  const status = laundry ? 'In the wash' : isGhost ? 'Bounty +50' : item.wearCount ? `Worn ${item.wearCount}×` : 'Unworn';
  return <View style={styles.cell}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${status}`} onPress={() => router.push(`/item/${item.id}`)}
      style={({ pressed }) => pressed && { opacity: 0.8 }}>
      <View style={styles.photo}><Photo item={item} /></View>
      <View style={styles.caption}>
        <Label size={16} lines={2} style={{ fontFamily: Y.medium, lineHeight: 20 }}>{item.name}</Label>
        <Label size={13} color={isGhost && !laundry ? Y.mint : Y.grey}>{status}</Label>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`Favourite ${item.name}`} accessibilityState={{ selected: !!item.favourite }}
      onPress={favourite} style={({ pressed }) => [styles.heartTarget, pressed && { opacity: 0.6 }]}>
      <View style={[styles.heart, item.favourite && { backgroundColor: Y.yellow }]}>
        <Animated.View style={pop}><Glyph name="heart" size={16} fill={item.favourite ? Y.ink : 'none'} /></Animated.View>
      </View>
    </Pressable>
  </View>;
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Y.white },
  header: { marginHorizontal: -10, gap: 12, paddingBottom: 12 },
  find: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: Y.gutter },
  clear: { position: 'absolute', right: 0, top: 0, backgroundColor: 'transparent' },
  tabsFrame: { marginHorizontal: Y.gutter, padding: 4, borderRadius: 16, backgroundColor: Y.surface },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  cell: { marginHorizontal: 6, marginBottom: 16 },
  photo: { width: '100%', aspectRatio: 0.9, backgroundColor: Y.surface, borderRadius: Y.cardRadius, overflow: 'hidden' },
  caption: { paddingTop: 8, paddingHorizontal: 4, gap: 2 },
  heartTarget: { position: 'absolute', right: 0, top: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  heart: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: Y.white },
  empty: { paddingHorizontal: 10, paddingVertical: 22, gap: 16 },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(23,19,14,0.45)' },
  sheet: { width: '100%', maxWidth: Platform.OS === 'web' ? 390 : 540, maxHeight: '90%', borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: Y.white, overflow: 'hidden' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { height: Y.controlSize, paddingLeft: 18, paddingRight: 48, borderRadius: 24, borderWidth: 1, borderColor: Y.outline, fontFamily: Y.font, fontSize: 16, color: Y.ink },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
