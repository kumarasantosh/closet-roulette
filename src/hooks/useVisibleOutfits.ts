import { useMemo } from 'react';
import { visibleOutfits } from '../domain/outfit-actions';
import { useStore } from '../store/store';

export function useVisibleOutfits(date: string) {
  const outfits = useStore((s) => s.outfits);
  return useMemo(() => visibleOutfits(outfits, date), [outfits, date]);
}
