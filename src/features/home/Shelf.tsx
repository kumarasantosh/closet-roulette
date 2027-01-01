// The pieces that have waited longest, as a row of photos to scroll through.
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Item } from '../../domain/types';
import { Label, Photo } from '../yellow/ui';
import { Y } from '../yellow/design';

export function Shelf({ items, onOpen }: { items: Item[]; onOpen: (item: Item) => void }) {
  return <View style={{ gap: 12 }}>
    <Label size={24} style={styles.title}>Give these a turn</Label>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {items.map((item) => {
        const worn = item.wearCount ? `Worn ${item.wearCount} ${item.wearCount === 1 ? 'time' : 'times'}` : 'Not worn yet';
        return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.name}. ${worn}`} onPress={() => onOpen(item)} style={({ pressed }) => [styles.piece, pressed && { opacity: 0.7 }]}>
          <View style={styles.photo}><View style={{ flex: 1 }}><Photo item={item} /></View></View>
          <Label size={14} lines={1} style={{ fontFamily: Y.medium }}>{item.name}</Label>
          <Label size={13} color={Y.grey}>{worn}</Label>
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  title: { fontFamily: Y.serif, lineHeight: 30, marginHorizontal: Y.gutter },
  row: { paddingHorizontal: Y.gutter, gap: 12 },
  piece: { width: 128 },
  photo: { height: 156, borderRadius: Y.cardRadius, backgroundColor: Y.surface, padding: 12, marginBottom: 8, overflow: 'hidden' },
});
