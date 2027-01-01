import { useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/store';
import { useWeatherSync } from '../hooks/useWeather';
import { OCCASION_LABEL, OCCASIONS, VIBES, type Occasion, type Vibe } from '../domain/catalog';
import { requestNotifications, scheduleMorningSpin } from '../features/notify';
import { cue } from '../sound/feedback';
import { Action, Arrival, Glyph, Label, Photo, Pill, Switch } from '../features/yellow/ui';
import { Y } from '../features/yellow/design';
import { clock, THERMAL, thermalStep, TIMES } from '../features/yellow/prefs';

const STEPS = [
  { title: 'Make it\nfeel like you.', hint: 'A few details. Better daily picks.', photo: 'shirt' },
  { title: 'Your kind\nof comfort.', hint: 'Because 18° feels different to everyone.', photo: 'coat' },
  { title: 'Dress for\nyour real life.', hint: 'Where does a typical week take you?', photo: 'sneakers' },
  { title: 'Good mornings\nstart here.', hint: 'Your outfit, at the right time.', photo: 'intro' },
] as const;

export default function Setup() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ onboarding?: string; next?: string }>();
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const refreshWeather = useWeatherSync(false);
  const onboarding = params.onboarding === '1' || !profile.onboarded;
  const [step, setStep] = useState(0);
  const [name, setName] = useState(profile.name);
  // The welcome screen already asked; only ask again when editing preferences.
  const [askName] = useState(() => !onboarding || !profile.name);
  const [vibes, setVibes] = useState<Vibe[]>(profile.vibes.filter((v) => v !== 'Mixed'));
  const [mu, setMu] = useState<number>(thermalStep(profile.thermalMu));
  const [week, setWeek] = useState<Occasion[]>(profile.occasions);
  const [time, setTime] = useState<[number, number]>([profile.spinHour, profile.spinMinute]);
  const [reminder, setReminder] = useState(!!profile.notify);
  const [city, setCity] = useState(profile.location?.city);
  const [locationMessage, setLocationMessage] = useState('');
  const [notificationMessage, setNotificationMessage] = useState('');
  const [busy, setBusy] = useState<'location' | 'notifications' | 'save' | null>(null);
  const saving = useRef(false);
  const page = STEPS[step];
  const toggle = <T,>(list: T[], v: T) => list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  function move(next: number) {
    Keyboard.dismiss();
    cue('swish');
    setStep(next);
  }

  async function askLocation() {
    if (busy) return;
    setBusy('location');
    try {
      const res = await Location.requestForegroundPermissionsAsync();
      if (!res.granted) {
        setLocationMessage('Location is off. You can enable it later in Settings.');
        return;
      }
      await refreshWeather(true);
      const found = useStore.getState().profile.location;
      setCity(found ? found.city ?? 'Location connected' : undefined);
      setLocationMessage(found ? 'Weather will help pick your layers.' : 'Couldn’t find your location. Try again, or continue for now.');
      if (found) cue('success');
    } catch {
      setLocationMessage('Couldn’t get your location. You can continue and try later.');
    } finally { setBusy(null); }
  }

  async function toggleReminder(on: boolean) {
    if (busy) return;
    if (!on) { setReminder(false); setNotificationMessage(''); return; }
    setBusy('notifications');
    try {
      const ok = await requestNotifications();
      setReminder(ok);
      setNotificationMessage(ok ? 'One gentle reminder each morning.' : 'Notifications aren’t available. You can enable them later in Settings.');
    } finally { setBusy(null); }
  }

  async function done() {
    if (saving.current || busy) return;
    saving.current = true;
    setBusy('save');
    setProfile({
      name: name.trim(), vibes: vibes.length ? vibes : ['Mixed'], occasions: week,
      thermalMu: mu, thermalVar: 4, spinHour: time[0], spinMinute: time[1],
      onboarded: true, notify: reminder,
    });
    if (reminder) await scheduleMorningSpin(time[0], time[1]);
    else if (profile.notify) await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
    cue('success');
    if (onboarding) router.replace(params.next === 'add' || useStore.getState().items.length === 0 ? '/add' : '/');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
    <StatusBar style="dark" />
    <View style={[styles.top, { paddingTop: Math.max(insets.top, 20) }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={step ? 'Previous step' : 'Back'} disabled={!!busy} onPress={() => {
        if (step) move(step - 1);
        else if (onboarding) router.replace('/onboarding');
        else if (router.canGoBack()) router.back();
        else router.replace('/');
      }} style={styles.back}><Glyph name="back" /></Pressable>
      <Label size={15} style={{ fontFamily: Y.medium }}>{onboarding ? 'Make it yours' : 'About you'}</Label>
      <Label size={14} style={{ width: 48, textAlign: 'right' }}>{step + 1} / 4</Label>
    </View>
    <View accessibilityLabel={`Step ${step + 1} of 4`} style={styles.progress}>
      {STEPS.map((_, i) => <View key={i} style={[styles.segment, { backgroundColor: i <= step ? Y.ink : 'rgba(23,19,14,0.18)' }]} />)}
    </View>
    <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Arrival>
        <View style={styles.hero}>
          <Label size={40} style={styles.title}>{page.title}</Label>
          <View style={styles.heroPhoto}><Photo photo={page.photo} /></View>
        </View>
        <Label size={16} style={{ marginTop: 16 }}>{page.hint}</Label>
      </Arrival>
      <Arrival delay={80} style={styles.panel}>
        {step === 0 && <>
          {askName && <>
            <Q label="What should we call you?" hint="Optional. First names are perfect." />
            <TextInput value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={Y.grey} autoCapitalize="words" autoComplete="given-name" maxLength={40} returnKeyType="done" accessibilityLabel="Your name" style={styles.input} />
          </>}
          <Q label="Your style" hint="Pick as many as you like." />
          <View style={styles.wrap}>{VIBES.filter((v) => v !== 'Mixed').map((v) => <Pill key={v} label={v} selected={vibes.includes(v)} onPress={() => setVibes((l) => toggle(l, v))} />)}</View>
        </>}
        {step === 1 && <>
          <Q label="How do you usually feel?" hint="We’ll adjust the warmth of your outfits." />
          {THERMAL.map((t, i) => <Pressable key={t.label} accessibilityRole="radio" aria-checked={mu === t.mu} accessibilityState={{ checked: mu === t.mu }} onPress={() => { cue('chip'); setMu(t.mu); }} style={[styles.choice, mu === t.mu && styles.chosen]}>
            <View style={{ flex: 1 }}><Label size={20}>{t.label}</Label><Label size={13} color={Y.grey}>{['An extra layer is always welcome.', 'Somewhere in the middle.', 'Keep it light and breathable.'][i]}</Label></View>
            <View style={[styles.radio, mu === t.mu && { backgroundColor: Y.ink, borderColor: Y.ink }]}>{mu === t.mu && <Glyph name="check" size={17} color={Y.yellow} />}</View>
          </Pressable>)}
        </>}
        {step === 2 && <>
          <Q label="Your typical week" hint="Choose all the places you dress for." />
          <View style={styles.wrap}>{OCCASIONS.map((o) => <Pill key={o} label={OCCASION_LABEL[o]} selected={week.includes(o)} onPress={() => setWeek((l) => toggle(l, o))} />)}</View>
          <View style={styles.note}><Glyph name="closet" size={30} /><Label size={17} style={{ flex: 1 }}>Same closet. A fit for every kind of day.</Label></View>
          <Label size={13} color={Y.grey}>You can change the occasion before each spin.</Label>
        </>}
        {step === 3 && <>
          <View style={styles.row}><View style={{ flex: 1 }}><Label size={17}>Morning reminder</Label><Label size={13} color={Y.grey}>A nudge when it’s time to get dressed.</Label></View><Switch label="Morning reminder" value={reminder} onChange={toggleReminder} /></View>
          <View style={styles.wrap}>{TIMES.map(([h, m]) => <Pill key={`${h}:${m}`} label={`${clock(h, m)} AM`} selected={time[0] === h && time[1] === m} onPress={() => setTime([h, m])} />)}</View>
          {notificationMessage ? <Label size={13} color={Y.grey}>{notificationMessage}</Label> : null}
          <View style={styles.divider} />
          <Q label="Dress for the weather" hint="Use your location for the local forecast. No background tracking." />
          <Action white label={busy === 'location' ? 'Finding you…' : city ?? 'Use my location'} disabled={!!busy} onPress={askLocation} style={{ backgroundColor: Y.surface }} />
          {locationMessage ? <Label size={13} color={Y.grey}>{locationMessage}</Label> : null}
          <Label size={12} color={Y.grey}>Both are optional. You can turn them on later.</Label>
        </>}
      </Arrival>
    </ScrollView>
    <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) }]}>
      <Action arrow label={busy === 'save' ? 'Saving…' : step < 3 ? 'Continue' : onboarding ? 'Let’s get dressed' : 'Save preferences'} disabled={!!busy} onPress={() => step < 3 ? move(step + 1) : done()} />
      <Label size={13} style={{ textAlign: 'center', marginTop: 10 }}>You can change these preferences anytime.</Label>
    </View>
  </KeyboardAvoidingView>;
}

function Q({ label, hint }: { label: string; hint?: string }) {
  return <View style={{ gap: 4 }}><Label size={18} style={{ fontFamily: Y.medium }}>{label}</Label>{hint ? <Label size={14} color={Y.grey}>{hint}</Label> : null}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Y.yellow },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Y.gutter, gap: 12 },
  back: { width: 48, height: 48, justifyContent: 'center' },
  progress: { flexDirection: 'row', gap: 6, marginHorizontal: Y.gutter, marginTop: 8, marginBottom: 20 },
  segment: { height: 4, borderRadius: 2, flex: 1 },
  content: { paddingHorizontal: Y.gutter, paddingBottom: 24 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, fontFamily: Y.serif, lineHeight: 42 },
  heroPhoto: { width: 68, height: 94, borderRadius: 16, overflow: 'hidden', backgroundColor: Y.surface },
  panel: { backgroundColor: Y.white, borderRadius: Y.cardRadius, padding: Y.gutter, marginTop: 16, gap: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { height: 52, borderRadius: 16, paddingHorizontal: 16, backgroundColor: Y.surface, fontFamily: Y.font, fontSize: 18, color: Y.ink },
  choice: { padding: 16, borderRadius: 20, borderWidth: 1, borderColor: Y.line, flexDirection: 'row', alignItems: 'center', gap: 8 },
  chosen: { borderColor: Y.ink, backgroundColor: Y.sunSoft },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: Y.grey, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 20, backgroundColor: Y.surface, borderRadius: 20, marginTop: 10 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  divider: { height: 1, backgroundColor: Y.line, marginVertical: 4 },
  footer: { paddingHorizontal: Y.gutter, paddingTop: 12 },
});
