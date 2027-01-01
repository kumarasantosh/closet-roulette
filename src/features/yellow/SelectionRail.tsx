import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

/** The indicator and hit targets use the same measured row, including on the narrow web canvas. */
export function SelectionRail({ index, count, color, radius, children, style }: {
  index: number; count: number; color: string; radius: number; children: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const [width, setWidth] = useState(0);
  const reduced = useReducedMotion();
  const position = useSharedValue(index);
  useEffect(() => {
    position.set(reduced ? index : withTiming(index, { duration: 220, easing: Easing.out(Easing.cubic) }));
  }, [index, reduced, position]);
  const segment = width / count;
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * segment }] }));
  return <View style={[styles.row, style]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
    {width > 0 && <Animated.View pointerEvents="none" style={[styles.indicator, { width: segment, backgroundColor: color, borderRadius: radius }, slide]} />}
    {children}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  indicator: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
