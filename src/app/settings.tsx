// Preferences (spec §4.10, feature 10): sound, haptics, reminder, units,
// temperature sensitivity, app icon, data export and delete.
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/store';
import { exportWardrobe } from '../features/settings/export';
import { Directory, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { Platform } from 'react-native';
import { OnDeviceSettings } from '../features/settings/OnDeviceSettings';
import { requestNotifications, scheduleMorningSpin } from '../features/notify';
import { cue } from '../sound/feedback';
import { Header, IconButton, Label, Pill, Row, Switch } from '../features/yellow/ui';
import { Y } from '../features/yellow/design';
import { clock, THERMAL, thermalStep, TIMES } from '../features/yellow/prefs';

// Optional native module: absent until the app is rebuilt with the icon plugin.
let icons: { supportsAlternateIcons: boolean; setAlternateAppIcon(n: string | null): Promise<string | null> } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  icons = require('expo-alternate-app-icons');
} catch {}
const ICONS = [{ name: null, label: 'Classic' }, { name: 'Sunny', label: 'Sunny' }, { name: 'Rain', label: 'Rain' }, { name: 'Scarf', label: 'Scarf' }, { name: 'Winter', label: 'Winter' }];

export default function Settings() {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const insets = useSafeAreaInsets();
  const [exporting, setExporting] = useState(false);
  const [iconsOk] = useState(() => { try { return !!icons?.supportsAlternateIcons; } catch { return false; } });

  async function setReminder(on: boolean, h = profile.spinHour, m = profile.spinMinute) {
    if (on && !(await requestNotifications())) {
      Alert.alert('Notifications are off', 'Turn them on for Closet Roulette in the Settings app.');
      setProfile({ notify: false });
      return;
    }
    setProfile({ notify: on, spinHour: h, spinMinute: m });
    if (on) scheduleMorningSpin(h, m);
    else {
      const N = await import('expo-notifications');
      N.cancelAllScheduledNotificationsAsync().catch(() => {});
    }
  }

  async function exportData() {
    if (exporting) return;
    setExporting(true);
    try { await exportWardrobe(); }
    catch (error) { Alert.alert('Couldn’t export your closet', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setExporting(false); }
  }

  function deleteAll() {
    Alert.alert('Delete everything?', 'Your closet, outfits, streak and preferences will be removed from this phone. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try {
          const N = await import('expo-notifications');
          if (Platform.OS !== 'web') await N.cancelAllScheduledNotificationsAsync();
          if (Platform.OS !== 'web') {
            const photos = new Directory(Paths.document, 'closet');
            if (photos.exists) photos.delete();
          }
          useStore.getState().resetAll();
          await Promise.allSettled([Image.clearDiskCache(), Image.clearMemoryCache()]);
          cue('negative'); router.replace('/onboarding');
        } catch (error) { Alert.alert('Couldn’t delete all data', error instanceof Error ? error.message : 'Please try again.'); }
      } },
    ]);
  }

  async function pickIcon(name: string | null) {
    try { await icons?.setAlternateAppIcon(name); setProfile({ appIcon: name }); cue('pop'); } catch (e) { cue('negative'); Alert.alert('Couldn’t change the icon', String(e)); }
  }

  const toggles = [
    { label: 'Sound effects', value: profile.sound, change: (v: boolean) => setProfile({ sound: v }) },
    { label: 'Haptics', value: profile.haptics, change: (v: boolean) => setProfile({ haptics: v }) },
    { label: 'Fahrenheit', value: profile.units === 'imperial', change: (v: boolean) => setProfile({ units: v ? 'imperial' : 'metric' }) },
    { label: 'Morning reminder', value: !!profile.notify, change: (v: boolean) => setReminder(v) },
  ];

  return <ScrollView style={{ flex: 1, backgroundColor: Y.white }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 30 }}>
    <IconButton glyph="back" size={18} label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ marginLeft: Y.gutter, marginBottom: 8 }} />
    <Header title="Preferences" />
    <View style={{ padding: Y.gutter, gap: 20 }}>
      <View style={styles.card}>
        {toggles.map((row, i) => <View key={row.label} style={[styles.toggle, i > 0 && styles.sepTop]}><Label size={16} style={{ flex: 1 }}>{row.label}</Label><Switch label={row.label} value={row.value} onChange={row.change} /></View>)}
      </View>

      {profile.notify ? <Section title={`Reminder · ${clock(profile.spinHour, profile.spinMinute)} AM`} hint="A notification every day at this time, in your phone’s local time.">
        {TIMES.map(([h, m]) => <Pill key={`${h}${m}`} label={clock(h, m)} selected={profile.spinHour === h && profile.spinMinute === m} onPress={() => setReminder(true, h, m)} />)}
      </Section> : null}

      <Section title="Temperature" hint="Tunes how warm your outfits are. It also learns from “too cold / too warm”.">
        {THERMAL.map((t) => <Pill key={t.label} label={t.label} selected={thermalStep(profile.thermalMu) === t.mu} onPress={() => setProfile({ thermalMu: t.mu, thermalVar: 4 })} />)}
      </Section>

      {iconsOk ? <Section title="App icon">
        {ICONS.map((ic) => <Pill key={ic.label} label={ic.label} selected={(profile.appIcon ?? null) === ic.name} onPress={() => pickIcon(ic.name)} />)}
      </Section> : null}

      <View style={styles.card}>
        <Row label="About you" value="Style and routine" onPress={() => router.push('/setup')} />
        <View style={styles.sep} />
        <Row label="Streak freezes" value={`${profile.streakFreezes} saved`} onPress={() => Alert.alert('Streak freezes', 'You earn one freeze for every 7-day streak. A freeze covers a missed day automatically.')} />
        <View style={styles.sep} />
        <Row label="Export my data" value={exporting ? 'Exporting…' : 'JSON'} onPress={exportData} />
        <View style={styles.sep} />
        <Row label="Delete all data" danger onPress={deleteAll} />
      </View>

      <OnDeviceSettings />
    </View>
  </ScrollView>;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <View>
    <Label size={18} style={{ fontFamily: Y.medium }}>{title}</Label>
    {hint ? <Label size={14} color={Y.grey} style={{ marginTop: 4 }}>{hint}</Label> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>{children}</View>
  </View>;
}

const styles = StyleSheet.create({
  card: { borderRadius: Y.cardRadius, backgroundColor: Y.surface, paddingHorizontal: Y.gutter },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, gap: 8 },
  sepTop: { borderTopWidth: 1, borderTopColor: Y.line },
  sep: { height: 1, backgroundColor: Y.line },
});
