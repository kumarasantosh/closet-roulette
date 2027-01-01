import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { uid } from '../../domain/dates';

/** Copy a picked photo out of the picker's cache into the app's documents so it persists. */
export function persistPhoto(uri: string): string {
  if (Platform.OS === 'web') return uri;
  try {
    const dir = new Directory(Paths.document, 'closet');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const ext = uri.split('.').pop()?.split('?')[0]?.toLowerCase() || 'jpg';
    const dest = new File(dir, `${uid()}.${ext.length <= 4 ? ext : 'jpg'}`);
    new File(uri).copy(dest);
    return dest.uri;
  } catch {
    return uri;
  }
}

export function deletePhoto(uri?: string) {
  if (!uri) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {}
}
