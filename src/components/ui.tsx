import type { ReactNode } from 'react';
import { Pressable, Text as NativeText, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { fonts, palette, type as T } from '../design/tokens';
import { useTheme } from '../design/theme';
import { cue } from '../sound/feedback';

export function Text({ v = 'body', color, style, ...rest }: TextProps & { v?: keyof typeof T; color?: string }) {
  const theme = useTheme();
  return <NativeText {...rest} allowFontScaling maxFontSizeMultiplier={1.4} style={[T[v] as TextStyle, { color: color ?? theme.ink }, style]} />;
}
export function PillButton({ label, onPress, fill, textColor, icon, style, disabled, small, sound = 'button', accessibilityLabel }: { label: string; onPress?: () => void; fill?: string; textColor?: string; icon?: ReactNode; style?: StyleProp<ViewStyle>; disabled?: boolean; small?: boolean; sound?: 'button' | 'chip' | 'none'; accessibilityLabel?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={() => { if (sound !== 'none') cue(sound); onPress?.(); }} style={({ pressed }) => [{ minHeight: small ? 44 : 62, backgroundColor: fill ?? palette.ink, borderRadius: small ? 22 : 31, flexDirection: 'row', gap: 8, paddingHorizontal: small ? 16 : 24, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}>{icon}<Text v="label" color={textColor ?? palette.paper} style={{ fontSize: small ? 13 : 15, letterSpacing: 1 }}>{label}</Text></Pressable>;
}
export function Chip({ label, selected, onPress, onDark, dashed, swatch, style, small }: { label: string; selected?: boolean; onPress?: () => void; onDark?: boolean; dashed?: boolean; swatch?: string; style?: StyleProp<ViewStyle>; small?: boolean }) {
  const theme = useTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} onPress={() => { cue('chip'); onPress?.(); }} style={({ pressed }) => [{ minHeight: 44, borderRadius: 22, backgroundColor: selected ? theme.accent : onDark ? palette.ink2 : theme.paper2, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: small ? 14 : 18, opacity: pressed ? 0.7 : 1, ...(dashed && !selected ? { borderWidth: 1, borderStyle: 'dashed', borderColor: theme.line } as const : {}) }, style]}>{swatch && <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: swatch, borderWidth: 1, borderColor: theme.line }} />}<Text v="label" color={selected ? palette.ink : onDark ? palette.paper : theme.ink} style={{ fontSize: small ? 13 : 14 }}>{label}</Text></Pressable>;
}
export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const theme = useTheme();
  return <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => { cue('toggle'); onChange(!value); }} style={{ minHeight: 44, justifyContent: 'center' }}><View style={{ width: 52, height: 30, padding: 3, borderRadius: 15, backgroundColor: value ? theme.accent : theme.paper2, alignItems: value ? 'flex-end' : 'flex-start' }}><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: theme.ink }} /></View></Pressable>;
}
export function Card({ children, style, color }: { children: ReactNode; style?: StyleProp<ViewStyle>; color?: string }) { const theme = useTheme(); return <View style={[{ backgroundColor: color ?? theme.paper2, borderRadius: 26, padding: 20 }, style]}>{children}</View>; }
export function MonoLabel({ children, color, style }: { children: ReactNode; color?: string; style?: StyleProp<TextStyle> }) { return <Text v="micro" color={color} style={style}>{children}</Text>; }
export const handFont = fonts.body;
