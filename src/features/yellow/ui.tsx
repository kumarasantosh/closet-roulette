import { Image, type ImageSource } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ImageStyle, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, { FadeInDown, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import type { Item } from '../../domain/types';
import { CATEGORY } from '../../domain/catalog';
import { cue } from '../../sound/feedback';
import { illustrations, referenceImages, Y, type PhotoKey } from './design';
import { GarmentArt } from './GarmentArt';

export function Label({ children, size = 12, color = Y.ink, style, lines }: { children: ReactNode; size?: number; color?: string; style?: StyleProp<TextStyle>; lines?: number }) {
  return <Text maxFontSizeMultiplier={1.4} numberOfLines={lines} style={[{ fontFamily: Y.font, fontSize: size, color }, style]}>{children}</Text>;
}

/** Entrance for a block. Long pages stay quick: the stagger never exceeds 160 ms. */
export function Arrival({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  return <Animated.View entering={FadeInDown.duration(300).delay(Math.min(delay, 160)).reduceMotion(ReduceMotion.System)} style={style}>{children}</Animated.View>;
}

export type GlyphName = 'home' | 'closet' | 'flame' | 'plus' | 'heart' | 'back' | 'arrow' | 'menu' | 'settings' | 'filter' | 'check' | 'close' | 'pin' | 'swap' | 'spark' | 'lock' | 'user' | 'calendar';

export function Glyph({ name, size = 22, color = Y.ink, fill = 'none' }: { name: GlyphName; size?: number; color?: string; fill?: string }) {
  const paths = {
    home: 'M4 11 L12 4 L20 11 V20 H4 Z',
    closet: 'M9.5 6.5 A2.5 2.5 0 1 1 14 8 Q12 9 12 10.5 V11 L21 16.5 Q23 18 20.5 18 H3.5 Q1 18 3 16.5 L12 11',
    flame: 'M12 21.5 C7.5 21.5 5 18.4 5 14.8 C5 10.8 8.5 9.2 9 5.5 C11.5 7 12 9 11.8 10.8 C13.6 10 14.6 8 14.4 5 C17.6 7.6 19 11 19 14.8 C19 18.4 16.5 21.5 12 21.5 Z',
    plus: 'M12 4 V20 M4 12 H20',
    heart: 'M12 20 C6 16 3 12.5 3 9 C3 6.2 5.2 4 8 4 C9.7 4 11.1 4.9 12 6.2 C12.9 4.9 14.3 4 16 4 C18.8 4 21 6.2 21 9 C21 12.5 18 16 12 20 Z',
    back: 'M15 5 L8 12 L15 19', arrow: 'M5 12 H19 M14 7 L19 12 L14 17',
    settings: 'M4 6 H7 M13 6 H20 M4 18 H7 M13 18 H20 M4 12 H12 M18 12 H20 M13 6 A3 3 0 1 1 7 6 A3 3 0 1 1 13 6 M18 12 A3 3 0 1 1 12 12 A3 3 0 1 1 18 12 M13 18 A3 3 0 1 1 7 18 A3 3 0 1 1 13 18',
    menu: 'M2 5 H22 M9 12 H22 M14 19 H22', filter: 'M4 8 H14 M18 8 H20 M4 16 H6 M10 16 H20',
    check: 'M5 12.5 L10 17.5 L19 7.5', close: 'M6 6 L18 18 M18 6 L6 18',
    pin: 'M9 4 H15 L14 10 L17 14 H7 L10 10 Z M12 14 V21',
    swap: 'M4 8 H17 M14 5 L17 8 L14 11 M20 16 H7 M10 13 L7 16 L10 19',
    spark: 'M12 3 L13.8 9.2 L20 11 L13.8 12.8 L12 19 L10.2 12.8 L4 11 L10.2 9.2 Z',
    lock: 'M7 11 V8 A5 5 0 0 1 17 8 V11 M5 11 H19 V20 H5 Z',
    user: 'M12 12 A4 4 0 1 0 12 4 A4 4 0 0 0 12 12 Z M4.5 20 C5.5 16 8.5 14.5 12 14.5 C15.5 14.5 18.5 16 19.5 20',
    calendar: 'M4 6 H20 V20 H4 Z M4 10.5 H20 M8.5 3.5 V7 M15.5 3.5 V7',
  };
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none"><Path d={paths[name]} fill={fill} stroke={color} strokeWidth={name === 'check' ? 1.8 : 1.5} strokeLinecap="round" strokeLinejoin="round" />{name === 'filter' && <><Circle cx={16} cy={8} r={2} stroke={color} strokeWidth={1.5} /><Circle cx={8} cy={16} r={2} stroke={color} strokeWidth={1.5} /></>}</Svg>;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Action({ label, onPress, white, accent, arrow, disabled, style, icon }: { label: string; onPress: () => void; white?: boolean; accent?: boolean; arrow?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; icon?: ReactNode }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <AnimatedPressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPressIn={() => { if (!reduced) scale.set(withSpring(0.975, { damping: 18, stiffness: 350 })); }} onPressOut={() => scale.set(reduced ? 1 : withSpring(1, { damping: 15, stiffness: 280 }))} onPress={() => { cue('button'); onPress(); }} style={[{ minHeight: 52, paddingVertical: 6, borderRadius: 28, backgroundColor: accent ? Y.yellow : white ? Y.white : Y.ink, paddingLeft: arrow ? 22 : 20, paddingRight: arrow ? 6 : 20, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: arrow ? 'space-between' : 'center', opacity: disabled ? 0.45 : 1 }, style, animated]}>
    {icon}
    <Label size={16} color={white || accent ? Y.ink : Y.white} style={{ fontFamily: Y.medium, textAlign: arrow ? 'left' : 'center', flexShrink: 1 }}>{label}</Label>
    {arrow && <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: accent ? Y.ink : Y.yellow, alignItems: 'center', justifyContent: 'center' }}><Glyph name="arrow" size={21} color={accent ? Y.yellow : Y.ink} /></View>}
  </AnimatedPressable>;
}

/** Round 48-point icon control. `label` is what a screen reader announces. */
export function IconButton({ glyph, label, onPress, size = 22, color, fill, selected, style }: { glyph: GlyphName; label: string; onPress: () => void; size?: number; color?: string; fill?: string; selected?: boolean; style?: StyleProp<ViewStyle> }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [{ width: Y.controlSize, height: Y.controlSize, borderRadius: Y.controlSize / 2, backgroundColor: Y.surface, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }, style]}>
    <Glyph name={glyph} size={size} color={color} fill={fill} />
  </Pressable>;
}

export function Illustration({ name, size = 116, onLoadEnd }: { name: keyof typeof illustrations; size?: number; onLoadEnd?: () => void }) {
  return <Image alt="" source={illustrations[name]} recyclingKey={name} contentFit="contain" accessible={false}
    cachePolicy="memory-disk" onLoadEnd={onLoadEnd} style={{ width: size, height: size, alignSelf: 'center' }} />;
}

// Existing demo closets retain their IDs and receive the matching photography.
const samplePhotos: Record<string, PhotoKey> = {
  'White tee': 'tee',
  'White crew tee': 'tee',
  'Oxford shirt': 'oxford',
  'Printed shirt': 'shirt',
  'Printed blue shirt': 'shirt',
  'Black jeans': 'jeans',
  'White sneakers': 'whiteSneakers',
  'Tan sneakers': 'sneakers',
  'Camel coat': 'coat',
  'Rust bomber': 'bomber',
  'Rust bomber jacket': 'bomber',
  'Leather jacket': 'leather',
  'Graphic tee': 'graphic',
  'Grey crewneck': 'crewneck',
  'White sweatshirt': 'sweatshirt',
  'Grey tee': 'greytee',
  'Black tee': 'blackTee',
  'Breton stripe tee': 'stripeTee',
  'Navy striped shirt': 'stripeShirt',
  'Flannel check shirt': 'flannel',
  'Mustard kurta': 'kurta',
  'Olive hoodie': 'hoodie',
  'Denim jacket': 'denim',
  'Black blazer': 'blazer',
  'Blue jeans': 'blueJeans',
  'Beige chinos': 'chinos',
  'Charcoal trousers': 'trousers',
  'Khaki shorts': 'shorts',
  'Pleated skirt': 'skirt',
  'Floral midi dress': 'dress',
  'Black boots': 'boots',
  'Brown loafers': 'loafers',
  'Teal runners': 'runners',
  'Tan sandals': 'sandals',
  'Wool scarf': 'scarf',
  'Sunglasses': 'sunglasses',
};

export function photoFor(item?: Item): PhotoKey | undefined {
  if (!item) return undefined;
  return item.referencePhoto ?? (Object.hasOwn(samplePhotos, item.name) ? samplePhotos[item.name] : undefined);
}

export function Photo({ item, photo, style, blur = 0, grey = false, onLoadEnd }: { item?: Item; photo?: PhotoKey; style?: StyleProp<ImageStyle>; blur?: number; grey?: boolean; onLoadEnd?: () => void }) {
  const key = photo ?? photoFor(item);
  // A recycled cell must not carry a failed URL over to the next item.
  const [unavailable, setUnavailable] = useState<string>();
  const uri = item?.imageUri;
  const source: ImageSource | number | null = item?.imageUri ? { uri: item.imageUri } : key ? referenceImages[key] : null;
  const contain = item?.imageUri
    ? item.cutout || item.imageUri === item.studioImageUri
    : key !== 'intro';
  if (source && (!uri || uri !== unavailable)) return <Image
    source={source} accessible={!!item} alt={item?.name ?? ''} accessibilityLabel={item?.name}
    recyclingKey={uri ?? item?.id ?? key} cachePolicy="memory-disk" allowDownscaling
    contentPosition={photo === 'intro' ? 'top' : undefined} contentFit={contain ? 'contain' : 'cover'}
    onLoadEnd={onLoadEnd} onError={uri ? () => setUnavailable(uri) : undefined}
    style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }, grey && { opacity: 0.55 }, style]}
    blurRadius={blur}
  />;
  if (item && CATEGORY[item.category]) return <GarmentArt item={item} style={[StyleSheet.absoluteFill, grey && { opacity: 0.55 }]} />;
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: Y.tile }]} />;
}

export function Switch({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const x = useSharedValue(value ? 22 : 0);
  useEffect(() => { x.set(withSpring(value ? 22 : 0, { damping: 15, stiffness: 250 })); }, [value, x]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} hitSlop={8} onPress={() => { cue('toggle'); onChange(!value); }} style={{ width: 54, height: 32, padding: 3, borderRadius: 16, backgroundColor: value ? Y.yellow : Y.line }}>
    <Animated.View style={[{ width: 26, height: 26, borderRadius: 13, backgroundColor: Y.ink }, animated]} />
  </Pressable>;
}

export function Pill({ label, selected, onPress, dark }: { label: string; selected?: boolean; onPress: () => void; dark?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!selected }} onPress={() => { cue('chip'); onPress(); }} style={({ pressed }) => ({ minHeight: Y.controlSize, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, justifyContent: 'center', opacity: pressed ? 0.7 : 1, backgroundColor: selected ? Y.yellow : dark ? Y.inkSoft : Y.surface })}>
    <Label size={15} color={selected ? Y.ink : dark ? Y.white : Y.ink} style={{ fontFamily: selected ? Y.medium : Y.font }}>{label}</Label>
  </Pressable>;
}

/** A tappable settings/profile row: label, optional value, chevron. */
export function Row({ label, value, onPress, danger }: { label: string; value?: string; onPress: () => void; danger?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={value ? [label, value].join(', ') : label} onPress={() => { cue('chip'); onPress(); }} style={({ pressed }) => ({ minHeight: 52, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
    <Label size={16} color={danger ? Y.danger : Y.ink} style={{ flex: 1 }}>{label}</Label>
    {value ? <Label size={14} color={Y.grey} style={{ maxWidth: '46%', textAlign: 'right' }}>{value}</Label> : null}
    <View style={{ transform: [{ rotate: '180deg' }] }}><Glyph name="back" size={16} color={Y.grey} /></View>
  </Pressable>;
}

export function Header({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return <View style={{ flexDirection: 'row', paddingHorizontal: Y.gutter, alignItems: 'center', gap: 12 }}>
    <View style={{ flex: 1 }}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ fontFamily: Y.serif, fontSize: 38, lineHeight: 42, color: Y.ink }}>{title}</Text>
      {subtitle && <Label size={15} color={Y.grey} style={{ marginTop: 2 }}>{subtitle}</Label>}
    </View>
    {children}
  </View>;
}

/** The user's initial on a marigold disc. Stands in for a profile photo, which the app never asks for. */
export function Avatar({ name, size = 44 }: { name?: string; size?: number }) {
  const initial = name?.trim().charAt(0).toUpperCase();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: Y.yellow, alignItems: 'center', justifyContent: 'center' }}>
    {initial ? <Label size={size * 0.46} style={{ fontFamily: Y.medium, lineHeight: size * 0.56 }}>{initial}</Label> : <Illustration name="avatar" size={size * 0.9} />}
  </View>;
}
