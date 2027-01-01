export type PhotoIssue = { code: string; message: string };
export type PhotoStatus = 'ready' | 'needs_retake' | 'unavailable' | 'choose_subject';
const RETAKE = new Set(['blurry', 'dark', 'bright', 'tiny', 'no_subject', 'not_clothing', 'low_resolution']);
export function requiresRetake(issues: PhotoIssue[]) {
  return issues.some((issue) => RETAKE.has(issue.code));
}
export function canSavePhoto(status: PhotoStatus | undefined, pending: boolean, review: boolean, colors: string[], cutout: boolean) {
  return status === 'ready' && !pending && !review && colors.length > 0 && cutout;
}

/** Variance of the Laplacian on a ≤256 px grey copy (same measure as the native modules). */
export const BLUR_MIN = 60;
/** Mean gamma-encoded luma, 0–1. Roughly Lab L* 20 and 95. */
export const DARK_MAX = 0.18;
export const BRIGHT_MIN = 0.95;
export const MIN_SIDE = 320;

export type QualitySample = { sharpness?: number; brightness?: number; width?: number; height?: number };

/** On-device quality gate: blur, exposure and resolution, checked before tags are trusted. */
export function photoQualityIssues(sample: QualitySample | null | undefined): PhotoIssue[] {
  if (!sample) return [];
  const issues: PhotoIssue[] = [];
  if (sample.width && sample.height && Math.min(sample.width, sample.height) < MIN_SIDE) {
    issues.push({ code: 'low_resolution', message: 'This photo is too small. Take a closer or larger photo.' });
  }
  if (sample.sharpness !== undefined && sample.sharpness > 0 && sample.sharpness < BLUR_MIN) {
    issues.push({ code: 'blurry', message: 'A bit blurry. Hold still for a sec?' });
  }
  if (sample.brightness !== undefined && sample.brightness > 0) {
    if (sample.brightness < DARK_MAX) issues.push({ code: 'dark', message: 'Too dark to see the colours. Try near a window.' });
    else if (sample.brightness > BRIGHT_MIN) issues.push({ code: 'bright', message: 'Too bright. Try out of direct light.' });
  }
  return issues;
}
