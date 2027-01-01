import { Asset } from 'expo-asset';
import { useId, useState } from 'react';
import { tintMatrix, type GarmentProps } from './tint';

// Browser SVG uses the same matrix as Skia without loading CanvasKit.
export function TintedGarment({ asset, color, children }: GarmentProps) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const [failed, setFailed] = useState(false);
  if (failed) return children;
  return <svg aria-hidden width="86%" height="86%" viewBox="0 0 512 512">
    <defs><filter id={id} colorInterpolationFilters="sRGB">
      <feColorMatrix type="matrix" values={tintMatrix(color).join(' ')} />
    </filter></defs>
    <image href={Asset.fromModule(asset).uri} width="512" height="512" filter={`url(#${id})`} onError={() => setFailed(true)} />
  </svg>;
}
