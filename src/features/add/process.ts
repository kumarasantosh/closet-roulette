// On-device photo analysis. iOS uses Apple Vision; Android uses bundled ML Kit.
// Web keeps pixels local and asks the person to confirm tags the browser cannot infer.
import { Platform } from 'react-native';
import { classifyImage, liftSubject, samplePixels, type PixelSample } from '../../../modules/closet-vision';
import { categorySuggestions, colorFamiliesFromPixels } from '../../domain/on-device-vision';
import { CATEGORY, type Pattern, type Style } from '../../domain/catalog';
import { photoQualityIssues, type QualitySample } from '../../domain/photo-quality';
import type { Item } from '../../domain/types';

export type Policy = 'solid' | 'suggest' | 'ask';
export type Hints = Partial<Record<'category' | 'pattern' | 'style', { alts: string[]; policy: Policy }>>;
export type PhotoStage = 'checking' | 'cutout' | 'analyzing' | 'photographing';

export class PhotoProcessingError extends Error {
  constructor(message: string, public retryable = true) { super(message); this.name = 'PhotoProcessingError'; }
}

export type Processed = {
  status: 'ready' | 'needs_retake' | 'unavailable' | 'choose_subject';
  stickerUri?: string;
  subjects?: string[];
  studioGenerated?: boolean;
  textRepaired?: boolean;
  studioUri?: string;
  issues: { code: string; message: string }[];
  colors: string[];
  category?: string;
  pattern?: Pattern;
  style?: Style;
  warmth?: number;
  hints: Hints;
  embedding?: number[];
  suggested: Record<string, unknown>;
  source: 'device' | 'none';
};

export async function processPhoto(
  uri: string,
  _memoryItems: Item[],
  options: { signal?: AbortSignal; onStage?: (stage: PhotoStage) => void; single?: boolean } = {},
): Promise<Processed> {
  const checkCancelled = () => { if (options.signal?.aborted) throw new PhotoProcessingError('Processing cancelled.'); };
  checkCancelled();
  options.onStage?.('checking');

  // Quality gate on the original photo, before any tags are suggested.
  const original = await samplePixels(uri) ?? await sampleInBrowser(uri);
  checkCancelled();
  const issues = photoQualityIssues(original);
  if (issues.length) {
    return { status: 'needs_retake', issues, colors: [], hints: {}, suggested: { onDevice: { quality: issues.map((i) => i.code) } }, source: 'device' };
  }

  // These native operations use the OS model/framework already on the device.
  // If unavailable (Expo Go or web), continue with the original photo and manual tags.
  options.onStage?.('cutout');
  const cutout = await liftSubject(uri);
  checkCancelled();
  options.onStage?.('analyzing');
  const [labels, nativeSample] = await Promise.all([
    classifyImage(uri),
    cutout ? samplePixels(cutout.uri) : Promise.resolve(original),
  ]);
  checkCancelled();
  const sample = nativeSample ?? (cutout ? await sampleInBrowser(cutout.uri) : original);
  const categories = categorySuggestions(labels);
  const category = categories[0];
  const colors = sample
    ? colorFamiliesFromPixels(sample.pixels, sample.border ?? [], !cutout)
    : [];
  const hints: Hints = {
    pattern: { alts: ['plain'], policy: 'ask' },
    style: { alts: ['minimal'], policy: 'ask' },
  };
  if (categories.length) hints.category = { alts: categories, policy: 'ask' };

  return {
    status: 'ready',
    stickerUri: cutout?.uri,
    issues: [],
    colors,
    category,
    warmth: category ? CATEGORY[category]?.warmth : undefined,
    hints,
    suggested: {
      onDevice: {
        labels,
        colorSampled: !!sample && colors.length > 0,
        cutout: !!cutout,
        requiresConfirmation: true,
      },
    },
    source: 'device',
  };
}

async function sampleInBrowser(uri: string): Promise<(PixelSample & QualitySample) | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    const image = new window.Image();
    image.src = uri;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Image could not be read.'));
    });
    const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const pixels: number[] = [];
    const border: number[] = [];
    const edge = Math.max(2, Math.floor(Math.min(canvas.width, canvas.height) * 0.06));
    const stride = Math.max(1, Math.floor((canvas.width * canvas.height) / 1500));
    const grey = new Float32Array(canvas.width * canvas.height);
    let opaque = 0;
    let brightness = 0;
    for (let p = 0, index = 0; p < data.length; p += 4, index++) {
      const red = data[p], green = data[p + 1], blue = data[p + 2], alpha = data[p + 3];
      grey[index] = 0.299 * red + 0.587 * green + 0.114 * blue;
      if (alpha < 230) continue;
      opaque++;
      brightness += 0.299 * red + 0.587 * green + 0.114 * blue;
      if (index % stride === 0) pixels.push(red, green, blue);
      const x = index % canvas.width, y = Math.floor(index / canvas.width);
      if ((x < edge || y < edge || x >= canvas.width - edge || y >= canvas.height - edge) && index % 3 === 0) border.push(red, green, blue);
    }
    return {
      pixels, border,
      opaqueShare: opaque / (canvas.width * canvas.height),
      sharpness: laplacianVariance(grey, canvas.width, canvas.height),
      brightness: opaque ? brightness / opaque / 255 : 0,
      width: image.naturalWidth, height: image.naturalHeight,
    };
  } catch {
    return null;
  }
}

/** Same blur score as the iOS/Android modules: variance of the 4-neighbour Laplacian. */
function laplacianVariance(grey: Float32Array, width: number, height: number): number {
  let sum = 0, sumSq = 0, n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const c = y * width + x;
      const lap = grey[c - 1] + grey[c + 1] + grey[c - width] + grey[c + width] - 4 * grey[c];
      sum += lap; sumSq += lap * lap; n++;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}
