import { requireOptionalNativeModule } from 'expo';

export type LiftResult = { uri: string; width: number; height: number; coverage: number; instances: number };
export type PixelSample = { pixels: number[]; border?: number[]; opaqueShare: number; sharpness: number; brightness: number };
export type VisionLabel = { label: string; confidence: number };

type Native = {
  liftSubject(uri: string): Promise<LiftResult | null>;
  samplePixels(uri: string, maxSamples: number): Promise<PixelSample>;
  classifyImage(uri: string): Promise<VisionLabel[]>;
};

// Null on Android, web, or a build without the module: callers fall back gracefully.
const native = requireOptionalNativeModule<Native>('ClosetVision');

export const isAvailable = !!native;

export let lastLiftError: string | null = null;

export async function liftSubject(uri: string): Promise<LiftResult | null> {
  if (!native) {
    lastLiftError = 'native module missing';
    return null;
  }
  try {
    const r = await native.liftSubject(uri);
    lastLiftError = r ? null : 'no subject found';
    return r;
  } catch (e) {
    lastLiftError = String(e);
    if (__DEV__) console.warn('[closet-vision] liftSubject failed:', e);
    return null;
  }
}

export async function samplePixels(uri: string, maxSamples = 1500): Promise<PixelSample | null> {
  if (!native) return null;
  try {
    return await native.samplePixels(uri, maxSamples);
  } catch {
    return null;
  }
}

export async function classifyImage(uri: string): Promise<VisionLabel[]> {
  if (!native) return [];
  try {
    return await native.classifyImage(uri);
  } catch (e) {
    if (__DEV__) console.warn('[closet-vision] classifyImage failed:', e);
    return [];
  }
}
