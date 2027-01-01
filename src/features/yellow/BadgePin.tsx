import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { pins } from './renders';

export function BadgePin({ code, earned }: { code: string; earned: boolean }) {
  const reduced = useReducedMotion();
  const offset = useSharedValue(-34);
  const pin = pins[code];
  useEffect(() => {
    if (earned && !reduced) offset.set(withTiming(74, { duration: 540 }));
  }, [offset, earned, reduced]);
  const shine = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }, { rotate: '24deg' }] }));
  if (!pin) return null;
  return <View aria-hidden style={{ width: 56, height: 56 }}>
    <Image alt="" source={earned ? pin.earned : pin.locked} recyclingKey={code + earned} cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
    {earned && !reduced && <View style={{ position: 'absolute', inset: 5, borderRadius: 24, overflow: 'hidden' }}>
      <Animated.View style={[{ width: 9, height: 64, marginTop: -8, backgroundColor: '#FFFFFF80' }, shine]} />
    </View>}
  </View>;
}
