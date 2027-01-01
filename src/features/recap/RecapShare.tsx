import { useRef, useState, type ComponentRef } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import type { Item } from '../../domain/types';
import { Illustration, Action, Label, Photo, photoFor } from '../yellow/ui';
import { Y } from '../yellow/design';

/** A static, reviewable export card. Capture waits for every visible photo. */
export function RecapShare({ range, looks, streak, coverage, pieces, onClose }: {
  range: string; looks: number; streak: number; coverage: number; pieces: Item[]; onClose: () => void;
}) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const ready = pieces.length ? pieces.slice(0, 4).every((i) => (!i.imageUri && !photoFor(i)) || loaded.has(i.id)) : loaded.has('art');
  async function share() {
    if (busyRef.current || !ready) return;
    busyRef.current = true; setBusy(true); setError('');
    let uri: string | undefined;
    try {
      if (Platform.OS !== 'web' && !(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
      uri = await captureRef(card, { format: 'png', width: 1080, height: 1440, result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile' });
      if (Platform.OS === 'web') {
        const link = document.createElement('a');
        link.href = uri; link.download = 'closet-roulette-week.png'; document.body.appendChild(link); link.click(); link.remove();
      } else await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share my week' });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Couldn’t share your week. Please try again.');
    } finally {
      if (uri) releaseCapture(uri);
      busyRef.current = false; setBusy(false);
    }
  }
  return <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busyRef.current) onClose(); }}>
    <View style={styles.overlay}><ScrollView contentContainerStyle={styles.content}>
      <View ref={card} collapsable={false} style={styles.card}>
        <Label size={12} style={{ letterSpacing: 2 }}>CLOSET ROULETTE</Label>
        <Label size={30} style={{ fontFamily: Y.medium, marginTop: 12 }}>MY WEEK, WORN.</Label>
        <Label size={11}>{range}</Label>
        <View style={styles.photos}>{pieces.slice(0, 4).map((item) => <View key={item.id} style={styles.photo}><Photo item={item} onLoadEnd={() => setLoaded((s) => new Set(s).add(item.id))} /></View>)}{!pieces.length && <View style={{ flex: 1, alignItems: 'center', gap: 10 }}><Illustration name="recap" size={100} onLoadEnd={() => setLoaded(new Set(['art']))} /><Label size={18}>A fresh start for next week.</Label></View>}</View>
        <View style={styles.stats}>{[[`${looks}/7`, 'LOOKS'], [`${streak}`, 'DAY STREAK'], [`${coverage}%`, 'COVERAGE']].map(([value, label]) => <View key={label} style={{ flex: 1 }}><Label size={28} style={{ fontFamily: Y.medium }}>{value}</Label><Label size={9}>{label}</Label></View>)}</View>
      </View>
      <View style={{ width: 300, gap: 8, marginTop: 16 }}>
        <Action label={busy ? 'Preparing…' : !ready ? 'Loading photos…' : Platform.OS === 'web' ? 'Download image' : 'Share image'} disabled={busy || !ready} onPress={share} />
        {!!error && <Label size={14} color={Y.white} style={{ backgroundColor: Y.ink, padding: 12 }}>{error}</Label>}
        <Action white label="Back to recap" disabled={busy} onPress={onClose} />
      </View>
    </ScrollView></View>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#000000BB', justifyContent: 'center' },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  card: { width: 300, height: 400, backgroundColor: Y.surface, padding: 20 },
  photos: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 14, overflow: 'hidden' },
  photo: { width: 127, height: 91, backgroundColor: Y.white, borderRadius: 14, overflow: 'hidden' },
  stats: { flexDirection: 'row', borderTopWidth: 1, borderColor: Y.ink, paddingTop: 10 },
});
