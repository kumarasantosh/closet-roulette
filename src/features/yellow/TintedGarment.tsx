import { Canvas, ColorMatrix, Image as SkiaImage, useImage } from '@shopify/react-native-skia';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { tintMatrix, type GarmentProps } from './tint';

export function TintedGarment({ asset, color, children }: GarmentProps) {
  const image = useImage(asset);
  const [size, setSize] = useState({ width: 0, height: 0 });
  if (!image) return children;
  return <View style={{ width: '86%', height: '86%' }} onLayout={({ nativeEvent: { layout } }) => setSize(layout)}>
    <Canvas style={StyleSheet.absoluteFill}>
      <SkiaImage image={image} fit="contain" x={0} y={0} width={size.width} height={size.height}>
        <ColorMatrix matrix={tintMatrix(color)} />
      </SkiaImage>
    </Canvas>
  </View>;
}
