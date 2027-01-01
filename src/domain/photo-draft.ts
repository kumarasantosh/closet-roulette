import type { PhotoStatus } from './photo-quality';
import { CATEGORY } from './catalog';
import type { Item } from './types';

/** Model output is provisional; edits made while a photo processes always win. */
export type PhotoAnalysis = {
  status?: PhotoStatus;
  studioGenerated?: boolean; studioUri?: string; stickerUri?: string; category?: string; colors: string[]; pattern?: Item['pattern'];
  style?: Item['style']; warmth?: number; embedding?: number[];
  suggested: Record<string, unknown>; issues: { code: string; message: string }[];
  hints: Partial<Record<'category' | 'pattern' | 'style', { policy: string; alts: string[] }>>;
};
export function applyPhotoAnalysis(item: Item, analysis: PhotoAnalysis, edited: (keyof Item)[] = []): Item {
  if (analysis.status && analysis.status !== 'ready') return {
    ...item, imageUri: item.originalImageUri ?? item.imageUri, cutout: false,
    suggested: { ...analysis.suggested, pipelineStatus: analysis.status, hints: analysis.hints, issues: analysis.issues },
  };
  const category = analysis.category && CATEGORY[analysis.category] ? analysis.category : item.category;
  const inferred: Partial<Item> = {
    name: CATEGORY[category]?.label ?? item.name, category,
    colors: analysis.colors.length ? analysis.colors : item.colors,
    pattern: analysis.pattern ?? item.pattern, style: analysis.style ?? item.style,
    warmth: analysis.warmth ?? CATEGORY[category]?.warmth ?? item.warmth,
  };
  for (const key of edited) delete inferred[key];
  return { ...item, ...inferred,
    cutoutImageUri: analysis.stickerUri, studioImageUri: analysis.studioUri, studioGenerated: !!analysis.studioGenerated,
    imageUri: analysis.studioUri ?? analysis.stickerUri ?? item.imageUri, cutout: !analysis.studioUri && !!analysis.stickerUri,
    embedding: analysis.embedding,
    suggested: { ...analysis.suggested, pipelineStatus: analysis.status, hints: analysis.hints, issues: analysis.issues },
  };
}

/** Preserve both versions; the user chooses which one represents their item. */
export function photoVersion(item: Item, original: boolean, transparent = false): Item {
  if (original && item.originalImageUri) return { ...item, imageUri: item.originalImageUri, cutout: false };
  if (transparent && item.cutoutImageUri) return { ...item, imageUri: item.cutoutImageUri, cutout: true };
  if (item.studioImageUri) return { ...item, imageUri: item.studioImageUri, cutout: false };
  return item;
}
