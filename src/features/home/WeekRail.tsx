import { Pressable, StyleSheet, View } from 'react-native';
import { addDays, DAY_LONG, DAY_SHORT, parseYmd, weekday } from '../../domain/dates';
import { Label } from '../yellow/ui';
import { Y } from '../yellow/design';

type Props = {
  today: string;
  selected: string;
  onSelect: (date: string) => void;
};

/** Seven equal columns on the page gutter. The chosen day is an ink disc. */
export function WeekRail({ today, selected, onSelect }: Props) {
  return <View style={styles.rail}>
    {Array.from({ length: 7 }, (_, k) => addDays(today, k)).map((date) => {
      const active = date === selected;
      const locked = date !== today;
      const day = parseYmd(date).getDate();
      return <Pressable key={date} accessibilityRole="button"
        accessibilityLabel={`${locked ? DAY_LONG[weekday(date)] : 'Today'} ${day}${locked ? ', look locked' : ''}`}
        accessibilityHint={locked ? 'Shows when this look unlocks' : 'Shows today’s look'}
        accessibilityState={{ selected: active }} onPress={() => onSelect(date)}
        style={({ pressed }) => [styles.day, pressed && { opacity: 0.6 }]}>
        <Label size={13} color={active ? Y.ink : Y.grey}>{DAY_SHORT[weekday(date)]}</Label>
        <View style={[styles.disc, active && { backgroundColor: Y.ink }]}>
          <Label size={16} color={active ? Y.white : Y.ink} style={styles.number}>{day}</Label>
        </View>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  rail: { flexDirection: 'row', paddingHorizontal: Y.gutter - 4 },
  day: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
  disc: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  number: { fontFamily: Y.medium, fontVariant: ['tabular-nums'] },
});
