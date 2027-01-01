import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { wardrobeExport } from '../../domain/export';
import { useStore } from '../../store/store';

/** Export structured records, without connection credentials or device location. */
export async function exportWardrobe() {
  const s = useStore.getState();
  const json = JSON.stringify(wardrobeExport(s), null, 2);
  const name = `closet-roulette-${new Date().toISOString().slice(0, 10)}.json`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is not available on this device.');
  const file = new File(Paths.cache, name);
  try {
    file.write(json);
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Export my closet' });
  } finally { if (file.exists) file.delete(); }
}
