import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import type { Item } from '../../domain/types';
import { cue } from '../../sound/feedback';
import { SpritePlayer } from './SpritePlayer';
import { Label, Photo } from './ui';
import { Y } from './design';

/** A finite reveal, so there is no background animation after processing. */
export function ProcessedPhoto({ item }: { item: Item }) {
  const reduced = useReducedMotion();
  const reveal = useSharedValue(item.cutout || item.studioImageUri && item.imageUri === item.studioImageUri ? 1 : 0);
  useEffect(() => {
    if (item.cutout || item.studioImageUri && item.imageUri === item.studioImageUri) { reveal.set(withTiming(1, { duration: reduced ? 160 : 650, easing: Easing.out(Easing.cubic) })); cue('peel'); }
  }, [item.cutout, item.studioImageUri, item.imageUri, reduced, reveal]);
  const originalStyle = useAnimatedStyle(() => ({ opacity: 1 - reveal.value, transform: [{ translateY: reduced ? 0 : -reveal.value * 360 }, { rotate: `${reduced ? 0 : -reveal.value * 12}deg` }] }));
  return <View style={{ flex: 1, backgroundColor: Y.tile }}><Photo item={item} />{item.originalImageUri && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, originalStyle]}><Photo item={{ ...item, imageUri: item.originalImageUri, cutout: false }} /></Animated.View>}</View>;
}

/** The stamp shown when a look is logged. `reward` is the chips line, e.g. "New pair +20". */
export function WearCelebration({ reward }: { reward?: string } = {}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const stamp = useSharedValue(reduced ? 27 : 0);
  useEffect(() => {
    cue('stamp');
    if (!reduced) {
      stamp.set(withTiming(27, { duration: 1125, easing: Easing.linear }));
      progress.set(withDelay(330, withTiming(1, { duration: 860, easing: Easing.out(Easing.quad) })));
    }
  }, [progress, stamp, reduced]);
  return <View pointerEvents="none" accessibilityLiveRegion="polite" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', zIndex: 100, backgroundColor: 'rgba(255,253,249,0.86)' }]}>
    {!reduced && Array.from({ length: 18 }, (_, k) => <Confetti key={k} k={k} progress={progress} />)}
    <SpritePlayer name="stamp" size={212} frame={stamp} />
    <Label size={36} style={{ fontFamily: Y.serif }}>Look logged</Label>
    <Label size={14} style={{ fontFamily: Y.medium, textAlign: 'center', marginTop: 4  }}>{reward || 'See you tomorrow'}</Label>
  </View>;
}
function Confetti({ k, progress }: { k: number; progress: { value: number } }) {
  const angle = k * 2.39996;
  const style = useAnimatedStyle(() => ({ opacity: progress.value === 0 ? 0 : 1 - progress.value, transform: [{ translateX: Math.cos(angle) * progress.value * 190 }, { translateY: Math.sin(angle) * progress.value * 270 + progress.value ** 2 * 130 }, { rotate: `${progress.value * (k % 2 ? 520 : -420)}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', width: 10, height: 10, borderRadius: 2, backgroundColor: [Y.yellow, Y.flame, Y.iris, Y.mintBright][k % 4] }, style]} />;
}
