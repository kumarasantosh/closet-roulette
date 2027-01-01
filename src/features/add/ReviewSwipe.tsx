import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Label } from '../yellow/ui';
import { Y } from '../yellow/design';

/** Horizontal review gestures yield to vertical scrolling and commit only once. */
export function ReviewSwipe({ children, canSave, onSave, onSkip }: { children: ReactNode; canSave: boolean; onSave: () => void; onSkip: () => void }) {
  const x = useSharedValue(0);
  const committing = useSharedValue(false);
  const reduced = useReducedMotion();
  const pan = Gesture.Pan().activeOffsetX([-24, 24]).failOffsetY([-18, 18])
    .onUpdate((e) => { if (!committing.value) x.set(canSave ? e.translationX : Math.min(0, e.translationX)); })
    .onEnd((e) => {
      if (committing.value) return;
      const save = canSave && e.translationX > 110;
      const skip = e.translationX < -110;
      if (save || skip) {
        committing.set(true);
        x.set(withTiming(save ? 480 : -480, { duration: reduced ? 0 : 200 }, (done) => { if (done) scheduleOnRN(save ? onSave : onSkip); }));
      } else x.set(withSpring(0, { damping: 20 }));
    }).onFinalize((_e, success) => { if (!success && !committing.value) { cancelAnimation(x); x.set(withSpring(0, { damping: 20 })); } });
  const motion = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${reduced ? 0 : x.value / 30}deg` }] }));
  const yes = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [20, 110], [0, 1], 'clamp') }));
  const no = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-110, -20], [1, 0], 'clamp') }));
  return <GestureDetector gesture={pan}><Animated.View style={motion}>
    {children}
    <Animated.View pointerEvents="none" style={[styles.stamp, { left: 16 }, yes]}><Label size={22}>SAVE</Label></Animated.View>
    <Animated.View pointerEvents="none" style={[styles.stamp, { right: 16 }, no]}><Label size={22}>SKIP</Label></Animated.View>
  </Animated.View></GestureDetector>;
}
const styles = StyleSheet.create({ stamp: { position: 'absolute', top: 20, borderWidth: 3, borderColor: Y.ink, backgroundColor: Y.yellow, borderRadius: 12, padding: 10 } });
