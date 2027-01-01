// The look of the day: a marigold card with the pieces laid out on one cream
// panel, a match score and a single action. Tap a piece to swap it, hold to keep it.
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { CATEGORY, type Slot } from '../../domain/catalog';
import type { MatchReport } from '../../domain/match';
import type { Item, Outfit } from '../../domain/types';
import { Glyph, Illustration, Label, Photo, photoFor } from '../yellow/ui';
import { Y } from '../yellow/design';
import { useDock } from '../yellow/dock';
import { MatchRing } from './MatchRing';

const SLOT_LABEL: Record<Slot, string> = { top: 'Top', bottom: 'Bottom', one_piece: 'Dress', shoes: 'Shoes', layer: 'Layer', accessory: 'Extra' };

/** Two columns. Four pieces make an even grid; with three, the tall piece takes a full column. */
function columnsFor(outfit: Outfit): [Slot[], Slot[]] {
  const s = outfit.slots;
  if (s.one_piece) return [['one_piece'], s.layer ? ['layer', 'shoes'] : ['shoes']];
  if (s.layer) return [['top', 'bottom'], ['layer', 'shoes']];
  return [['top', 'shoes'], ['bottom']];
}

type Props = {
  outfit?: Outfit;
  match?: MatchReport;
  items: Item[];
  /** Pieces can be swapped and kept (a proposed look for the day being viewed). */
  editable: boolean;
  onSwap: (slot: Slot) => void;
  onPin: (slot: Slot) => void;
  onOpen: (item: Item) => void;
  detailsOpen: boolean;
  onDetails: () => void;
  /** Why the look works, shown under the button when it is open. */
  details: ReactNode;
  children: ReactNode;
};

export function Stage({ outfit, match, items, editable, onSwap, onPin, onOpen, detailsOpen, onDetails, details, children }: Props) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { clearance } = useDock();
  // What the header, week row, button and tab bar need; the pieces take the rest,
  // so the main button stays above the tab bar on short and tall phones.
  const chrome = (height < 740 || width < 360 ? 336 : 400) + Math.max(0, insets.top - 8) + clearance - 8;
  const row = Math.round(Math.min(172, Math.max(104, (height - chrome) / 2)));
  const empty = !items.some((i) => !i.archived);
  return <View style={styles.stage}>
    <View style={styles.head}>
      <View style={{ flex: 1 }}>
        <Label size={34} lines={1} style={styles.title}>{outfit ? 'Today’s look' : empty ? 'Start your closet' : 'Your look is ready'}</Label>
        <Label size={15}>{match ? match.verdict : empty ? 'Three pieces make a first look' : 'Picked from your own clothes'}</Label>
      </View>
      {match ? <View style={styles.score}><MatchRing score={match.score} size={52} /></View> : null}
    </View>

    <View style={[styles.panel, { height: row * 2 + 36 }]}>
      {outfit ? columnsFor(outfit).map((column, c) => <View key={c} style={styles.column}>
        {column.map((slot) => {
          const item = items.find((i) => i.id === outfit.slots[slot]);
          const kept = !!outfit.locks?.[slot];
          const canSwap = editable && !kept && (outfit.alternatives[slot]?.length ?? 0) > 1;
          return <Piece key={slot} slot={slot} item={item} kept={kept} canSwap={canSwap}
            onPress={() => (canSwap ? onSwap(slot) : item && onOpen(item))}
            onLongPress={() => (item && editable ? onPin(slot) : item && onOpen(item))} />;
        })}
      </View>) : <Cover items={items} size={row * 1.5} />}
    </View>

    {children}
    {match ? <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }} onPress={onDetails} style={({ pressed }) => [styles.why, pressed && { opacity: 0.6 }]}>
        <Label size={15} style={{ fontFamily: Y.medium }}>Why it works</Label>
        <View style={{ transform: [{ rotate: detailsOpen ? '90deg' : '-90deg' }] }}><Glyph name="back" size={16} /></View>
      </Pressable>
      {detailsOpen && <View style={styles.details}>{details}</View>}
    </View> : null}
  </View>;
}

/** Before the reveal: a blurred sample of the closet that can't be read as today's look. */
function Cover({ items, size }: { items: Item[]; size: number }) {
  const active = items.filter((i) => !i.archived);
  const cards: Item[] = [];
  for (const slot of ['layer', 'top', 'bottom', 'shoes']) {
    const matches = active.filter((i) => CATEGORY[i.category]?.slot === slot);
    const item = matches.find((i) => i.imageUri || photoFor(i)) ?? matches[0];
    if (item) cards.push(item);
  }
  if (!active.length) return <View style={styles.centre}><Illustration name="closet" size={size} /></View>;
  return <View style={{ flex: 1 }}>
    <View aria-hidden style={styles.sample}>
      {cards.map((item) => <View key={item.id} style={styles.blurred}><Photo item={item} blur={10} /></View>)}
    </View>
    <View style={[StyleSheet.absoluteFill, styles.centre]}><View style={styles.lock}><Glyph name="lock" size={26} color={Y.yellow} /></View></View>
  </View>;
}

function Piece({ slot, item, kept, canSwap, onPress, onLongPress }: {
  slot: Slot; item?: Item; kept: boolean; canSwap: boolean; onPress: () => void; onLongPress: () => void;
}) {
  const scale = useSharedValue(1);
  const reduced = useReducedMotion();
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const hint = canSwap ? 'Swaps this piece. Hold to keep it in the look.' : kept ? 'Kept. Hold to release it.' : 'Opens this piece';
  return <Animated.View style={[{ flex: 1 }, pressed]}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item ? `${SLOT_LABEL[slot]}: ${item.name}${kept ? ', kept' : ''}` : `${SLOT_LABEL[slot]}, unavailable`}
      accessibilityHint={item ? hint : undefined}
      disabled={!item} accessibilityState={{ disabled: !item }}
      onPressIn={() => { if (!reduced) scale.set(withSpring(0.97, { damping: 18, stiffness: 320 })); }}
      onPressOut={() => scale.set(reduced ? 1 : withSpring(1, { damping: 14, stiffness: 240 }))}
      onPress={onPress} onLongPress={onLongPress} style={{ flex: 1, gap: 6 }}
    >
      <View style={styles.photo}>
        {item && <Animated.View key={item.id} entering={FadeIn.duration(240).reduceMotion(ReduceMotion.System)} style={StyleSheet.absoluteFill}><Photo item={item} /></Animated.View>}
      </View>
      <View style={styles.caption}>
        <Label size={14} lines={1} style={{ flexShrink: 1 }}>{item?.name ?? 'No longer here'}</Label>
        {kept ? <Glyph name="pin" size={14} fill={Y.ink} /> : canSwap ? <Glyph name="swap" size={14} color={Y.grey} /> : null}
      </View>
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  stage: { marginHorizontal: Y.gutter, borderRadius: 28, backgroundColor: Y.yellow, padding: 12, gap: 12 },
  head: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6 },
  title: { fontFamily: Y.serif, lineHeight: 40 },
  score: { width: 60, height: 60, borderRadius: 30, backgroundColor: Y.white, alignItems: 'center', justifyContent: 'center' },
  panel: { flexDirection: 'row', gap: 12, padding: 12, borderRadius: Y.cardRadius, backgroundColor: Y.white, overflow: 'hidden' },
  column: { flex: 1, gap: 12 },
  photo: { flex: 1, borderRadius: 12, overflow: 'hidden' },
  caption: { height: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  why: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  details: { borderRadius: Y.cardRadius, backgroundColor: Y.white, padding: 16 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sample: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  blurred: { width: '50%', height: '50%' },
  lock: { width: 64, height: 64, borderRadius: 32, backgroundColor: Y.ink, alignItems: 'center', justifyContent: 'center' },
});
