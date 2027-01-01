import type { ReactNode } from 'react';

export type GarmentProps = { asset: number; color: string; children: ReactNode };

// The render is neutral grey. Anchor each channel at the lit fabric's midtone
// while leaving highlight and shadow detail even for near-black and white.
export function tintMatrix(hex: string) {
  const matrix = [1, 3, 5].flatMap((index, channel) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    const slope = 0.35 + value * 0.55;
    const row = [0, 0, 0, 0, value - 0.69 * slope];
    row[channel] = slope;
    return row;
  });
  return [...matrix, 0, 0, 0, 1, 0];
}
