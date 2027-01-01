// Photo tagging runs with the operating system's on-device vision APIs.
import { Platform, StyleSheet, View } from 'react-native';
import { Y } from '../yellow/design';
import { Label } from '../yellow/ui';
import { isAvailable as hasNativeVision } from '../../../modules/closet-vision';

export function OnDeviceSettings() {
  const status = Platform.OS === 'ios'
    ? hasNativeVision ? 'Apple Vision is available in this app build.' : 'Rebuild the app to enable Apple Vision. Photos still save without a cut-out.'
    : Platform.OS === 'android'
      ? hasNativeVision ? 'On-device image labels are available in this app build.' : 'Rebuild the app to enable on-device image labels.'
      : 'Photo colors are sampled in your browser. Add or correct clothing tags before saving.';
  return (
    <View style={styles.card}>
      <Label size={17} style={{ fontFamily: Y.medium }}>Photo tagging</Label>
      <Label size={14} color={Y.grey} style={{ marginTop: 6 }}>
        Photos stay on this device. You can review and edit tags before saving each piece.
      </Label>
      <Label size={14} color={Y.grey} style={{ marginTop: 8 }}>{status}</Label>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Y.cardRadius, padding: Y.gutter, backgroundColor: Y.surface },
});
