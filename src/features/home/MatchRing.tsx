// The match score as a ring that fills and counts up whenever the look changes.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Label } from '../yellow/ui';
import { Y } from '../yellow/design';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Ring colour for a 0–100 match, on a light background. */
export function matchColour(score: number) {
  return score >= 84 ? Y.mint : score >= 72 ? Y.ink : Y.flameDeep;
}

export function MatchRing({ score, size = 76 }: { score?: number; size?: number }) {
  const reduced = useReducedMotion();
  const stroke = Math.max(3, Math.round(size * 0.075));
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const fill = useSharedValue(0);
  const [shown, setShown] = useState(score ?? 0);
  const current = useRef(score ?? 0);

  useEffect(() => {
    const target = score ?? 0;
    fill.set(withTiming(target / 100, { duration: reduced ? 0 : 700, easing: Easing.out(Easing.cubic) }));
    const from = current.current;
    if (reduced || from === target) {
      current.current = target;
      setShown(target);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      const p = Math.min(1, (Date.now() - started) / 600);
      const value = Math.round(from + (target - from) * (1 - (1 - p) ** 3));
      current.current = value;
      setShown(value);
      if (p >= 1) clearInterval(timer);
    }, 32);
    return () => clearInterval(timer);
  }, [score, reduced, fill]);

  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - fill.value) }));
  const colour = score == null ? Y.line : matchColour(score);
  return <View accessible accessibilityRole="text" accessibilityLabel={score == null ? 'Match score hidden until you reveal the look' : `Match score ${score} out of 100`} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <Svg width={size} height={size} style={{ position: 'absolute' }}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={Y.line} strokeWidth={stroke} fill="none" />
      <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={colour} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={`${length} ${length}`} animatedProps={ringProps} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </Svg>
    <Label size={size * 0.36} style={{ fontFamily: Y.medium, lineHeight: size * 0.38 }}>{score == null ? '?' : shown}</Label>
  </View>;
}
