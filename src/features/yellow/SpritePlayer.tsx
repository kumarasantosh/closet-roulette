import { Asset } from 'expo-asset';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import lock from '../../../assets/renders/lock.webp';
import stamp from '../../../assets/renders/stamp.webp';

const sprites = {
  lock: { source: lock, cols: 5, count: 24 },
  stamp: { source: stamp, cols: 6, count: 28 },
};

export async function preloadSprites() {
  await Promise.all(Object.values(sprites).map(async ({ source }) => {
    const asset = await Asset.fromModule(source).downloadAsync();
    return Image.prefetch(asset.localUri ?? asset.uri, 'memory-disk');
  }));
}

/** The shared frame runs on the UI thread. Clip one cell of a single decoded texture. */
export function SpritePlayer({ name, frame, size }: {
  name: keyof typeof sprites; frame: Readonly<SharedValue<number>>; size: number;
}) {
  const { source, cols, count } = sprites[name];
  const pose = useAnimatedStyle(() => {
    const index = Math.min(count - 1, Math.max(0, Math.round(frame.value)));
    return { transform: [{ translateX: -(index % cols) * size }, { translateY: -Math.floor(index / cols) * size }] };
  });
  return <View aria-hidden pointerEvents="none" style={{ width: size, height: size, overflow: 'hidden' }}>
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size * cols, height: size * Math.ceil(count / cols) }, pose]}>
      <Image alt="" accessible={false} source={source} cachePolicy="memory-disk" contentFit="fill" style={StyleSheet.absoluteFill} />
    </Animated.View>
  </View>;
}
