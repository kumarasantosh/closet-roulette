import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { DAY_LONG, MONTH_SHORT, parseYmd, weekday } from '../../domain/dates';
import type { DayWeather, Profile } from '../../domain/types';
import { toUnits } from '../../domain/weather';
import { Y } from '../yellow/design';
import { SpritePlayer } from '../yellow/SpritePlayer';
import { Action, Glyph, Label } from '../yellow/ui';

// A forecast is the only content a future date receives. No garment or match data.
type Props = {
  date: string;
  weather?: DayWeather;
  units: Profile['units'];
  onToday: () => void;
};

export function LockedDay({ date, weather, units, onToday }: Props) {
  const { height } = useWindowDimensions();
  const size = height < 740 ? 108 : 144;
  const closed = useSharedValue(0);
  const d = parseYmd(date);
  const day = DAY_LONG[weekday(date)];
  const forecast = weather && weather.source !== 'fallback' ? weather : undefined;
  return <View style={styles.stage}>
    <View style={styles.date}>
      <Label size={16} style={{ fontFamily: Y.medium }}>{day}, {d.getDate()} {MONTH_SHORT[d.getMonth()]}</Label>
    </View>
    <View style={[styles.orbit, { width: size + 32, height: size + 32 }]} aria-hidden>
      <View style={styles.inner}>
        <SpritePlayer name="lock" frame={closed} size={size} />
      </View>
    </View>
    <View style={styles.copy} accessibilityLiveRegion="polite">
      <Label size={34} style={styles.title}>Look locked</Label>
      <Label size={16} color={Y.grey} style={styles.center}>Unlocks on {day}.</Label>
    </View>
    {forecast && <View style={styles.forecast}>
      <Label size={14} color={Y.grey}>{forecast.source === 'cached' ? 'Saved forecast' : 'Forecast'}</Label>
      <Label size={15} style={styles.condition}>{forecast.condition} · {toUnits(forecast.tMin, units)}° to {toUnits(forecast.tMax, units)}°</Label>
    </View>}
    <Action white label="Back to today" icon={<Glyph name="back" size={18} />} onPress={onToday} />
  </View>;
}

const styles = StyleSheet.create({
  stage: { marginHorizontal: Y.gutter, backgroundColor: Y.surface, borderRadius: 28, padding: Y.gutter, gap: 16 },
  date: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 8 },
  orbit: { alignSelf: 'center', borderRadius: 90, alignItems: 'center', justifyContent: 'center' },
  inner: { backgroundColor: Y.inkSoft, borderRadius: 72, overflow: 'hidden' },
  copy: { gap: 4, paddingBottom: 4 },
  title: { fontFamily: Y.serif, textAlign: 'center' },
  center: { textAlign: 'center' },
  forecast: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', borderTopWidth: 1, borderColor: Y.line, paddingTop: 16, gap: 4 },
  condition: { textTransform: 'capitalize', fontFamily: Y.medium },
});
