import { Pressable, View } from 'react-native';
import { useTheme } from '../../design/theme';
import { Text } from '../../components/ui';
import { cue } from '../../sound/feedback';

export function WarmthDots({ value, onChange, color }: { value: number; onChange?: (v: number) => void; color: string }) {
  const theme = useTheme();
  return <View accessibilityRole="radiogroup" accessibilityLabel="Warmth" style={{ flexDirection: 'row', gap: 6 }}>{[1, 2, 3, 4, 5].map((n) => <Pressable key={n} disabled={!onChange} accessibilityRole="radio" accessibilityLabel={`Warmth ${n} of 5`} accessibilityState={{ checked: n === value }} onPress={() => { cue('chip'); onChange?.(n); }} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: value === n ? theme.accent : theme.paper2 }}><Text color={color} v="label">{n}</Text></Pressable>)}</View>;
}
