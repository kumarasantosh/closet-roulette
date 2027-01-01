// One card for the reasons to come back: today's three missions.
import { Pressable, StyleSheet, View } from 'react-native';
import { SWEEP_CHIPS, type Mission } from '../../domain/quests';
import { Glyph, Label } from '../yellow/ui';
import { Y } from '../yellow/design';

type Props = {
  missions: Mission[];
  swept: boolean;
  onMission: (m: Mission) => void;
};

export function Missions({ missions, swept, onMission }: Props) {
  const done = missions.filter((m) => m.done).length;
  return <View style={styles.card}>
    <View style={styles.head}>
      <Label size={24} style={{ fontFamily: Y.serif, lineHeight: 30, flex: 1 }}>Daily missions</Label>
      <Label size={14} color={Y.grey}>{done} / {missions.length}</Label>
    </View>
    <Label size={14} color={swept ? Y.mint : Y.grey} style={{ marginBottom: 6 }}>{swept ? `All complete · +${SWEEP_CHIPS} chips earned` : `Complete all three for +${SWEEP_CHIPS} chips.`}</Label>
    {missions.map((m) => <Pressable key={m.id}
      accessibilityRole="button" accessibilityLabel={`${m.label}${m.done ? ', done' : ''}`} accessibilityHint={m.hint}
      accessibilityState={{ disabled: m.done }} disabled={m.done} onPress={() => onMission(m)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <View style={[styles.check, m.done && { backgroundColor: Y.mint, borderColor: Y.mint }]}>{m.done && <Glyph name="check" size={13} color={Y.white} />}</View>
      <Label size={16} color={m.done ? Y.grey : Y.ink} style={{ flex: 1 }}>{m.label}</Label>
      {m.reward ? <Label size={13} color={m.done ? Y.mint : Y.grey} style={{ fontFamily: Y.medium }}>{m.reward}</Label> : null}
    </Pressable>)}
  </View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: Y.cardRadius, backgroundColor: Y.surface, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: Y.grey, alignItems: 'center', justifyContent: 'center' },
});
