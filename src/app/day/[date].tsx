import { Pressable, ScrollView, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store/store';
import { useLocalDate } from '../../hooks/useLocalDate';
import { useVisibleOutfits } from '../../hooks/useVisibleOutfits';
import { canRevealDay } from '../../domain/outfit-actions';
import { stampDate } from '../../domain/dates';
import { Illustration, Action, Glyph, Header, IconButton, Label, Photo } from '../../features/yellow/ui';
import { Y } from '../../features/yellow/design';

export default function LookHistory() {
  const { date } = useLocalSearchParams<{ date: string }>();
  const current = useLocalDate();
  const outfits = useVisibleOutfits(current);
  const items = useStore((s) => s.items);
  const insets = useSafeAreaInsets();
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !canRevealDay(date, current)) {
    return <Redirect href="/(tabs)/diary" />;
  }
  const outfit = outfits.find((o) => o.date === date && o.state === 'worn');
  return <ScrollView style={{ flex: 1, backgroundColor: Y.white }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }}>
    <IconButton glyph="back" size={18} label="Back" onPress={() => router.replace('/(tabs)/diary')} style={{ marginLeft: Y.gutter, marginBottom: 8 }} />
    <Header title="Your look" subtitle={stampDate(date)} />
    <View style={{ padding: Y.gutter, gap: Y.sectionGap }}>
      {outfit ? Object.entries(outfit.slots).map(([slot, id]) => {
        const item = items.find((it) => it.id === id);
        if (!item) return null;
        return <Pressable key={slot} accessibilityRole="button" accessibilityLabel={item.name}
          onPress={() => router.push(`/item/${item.id}`)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12,
            borderRadius: Y.cardRadius, backgroundColor: Y.surface, opacity: pressed ? 0.65 : 1 })}>
          <View style={{ width: 88, height: 100, borderRadius: 12, overflow: 'hidden', backgroundColor: Y.white }}>
            <Photo item={item} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Label size={14} color={Y.grey} style={{ textTransform: 'capitalize' }}>{slot.replace('_', ' ')}</Label>
            <Label size={17} style={{ fontFamily: Y.medium }}>{item.name}</Label>
          </View>
          <View style={{ transform: [{ rotate: '180deg' }] }}><Glyph name="back" size={16} color={Y.grey} /></View>
        </Pressable>;
      }) : <><Illustration name="streak" /><Label size={18}>No outfit was logged for this day.</Label></>}
      <Action label="Back to streak" onPress={() => router.replace('/(tabs)/diary')} />
    </View>
  </ScrollView>;
}
