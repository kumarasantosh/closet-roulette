// Two equal tiles under the look: this week's streak and the style level.
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { StyleLevel } from '../../domain/quests';
import { Illustration, Label } from '../yellow/ui';
import { Y } from '../yellow/design';

type Props = {
  streak: number;
  /** Monday to Sunday: whether a look was worn that day. */
  week: boolean[];
  level: StyleLevel;
  chips: number;
  onStreak: () => void;
  onLevel: () => void;
};

export function Tiles({ streak, week, level, chips, onStreak, onLevel }: Props) {
  const worn = week.filter(Boolean).length;
  return <View style={styles.row}>
    <Tile colour={Y.flameSoft} art="streak" value={`${streak} ${streak === 1 ? 'day' : 'days'}`} label="Current streak" onPress={onStreak}
      a11y={`Streak, ${streak} ${streak === 1 ? 'day' : 'days'}. ${worn} of 7 looks worn this week.`}>
      <View style={styles.dots}>{week.map((on, k) => <View key={k} style={[styles.dot, on && { backgroundColor: Y.flameDeep, borderColor: Y.flameDeep }]} />)}</View>
    </Tile>
    <Tile colour={Y.irisSoft} art="taste" value={level.title} label={level.nextTitle ? `${level.toGo.toLocaleString()} to ${level.nextTitle}` : `${chips.toLocaleString()} chips`} onPress={onLevel}
      a11y={`Level ${level.level}, ${level.title}. ${chips} chips.${level.nextTitle ? ` ${level.toGo} to ${level.nextTitle}.` : ''}`}>
      <View style={styles.track}><View style={[styles.fill, { width: `${level.progress * 100}%` }]} /></View>
    </Tile>
  </View>;
}

function Tile({ colour, art, value, label, a11y, onPress, children }: {
  colour: string; art: 'streak' | 'taste'; value: string; label: string; a11y: string; onPress: () => void; children: ReactNode;
}) {
  // Titles such as Tastemaker have to fit a half-width tile on the narrowest phones.
  const size = useWindowDimensions().width < 360 ? 24 : 30;
  return <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={({ pressed }) => [styles.tile, { backgroundColor: colour }, pressed && { opacity: 0.7 }]}>
    <View style={{ alignSelf: 'flex-start' }}><Illustration name={art} size={52} /></View>
    <View>
      <Label size={size} lines={1} style={{ fontFamily: Y.serif, lineHeight: 36 }}>{value}</Label>
      <Label size={14} lines={2}>{label}</Label>
    </View>
    {children}
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Y.sectionGap },
  tile: { flex: 1, borderRadius: Y.cardRadius, padding: 16, gap: 10 },
  dots: { height: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: Y.outline },
  track: { height: 10, borderRadius: 5, backgroundColor: Y.white, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: Y.iris },
});
