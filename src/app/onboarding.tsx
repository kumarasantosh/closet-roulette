import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Image } from 'expo-image';
import wardrobe from '../../assets/renders/wardrobe.webp';
import { useReducedMotion } from 'react-native-reanimated';
import { useStore } from '../store/store';
import { demoCloset } from '../domain/demo';
import { cue } from '../sound/feedback';
import { Action, Arrival, Glyph, Label } from '../features/yellow/ui';
import { Y, referenceImages } from '../features/yellow/design';

export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const saved = useStore((s) => s.profile.name);
  const [name, setName] = useState(saved);
  const [focused, setFocused] = useState(false);
  const leaving = useRef(false);
  const reduced = useReducedMotion();
  function begin(sample: boolean) {
    if (leaving.current) return;
    leaving.current = true;
    const state = useStore.getState();
    cue('swish');
    if (sample) {
      if (!state.items.length) state.addItems(demoCloset());
      state.setProfile({ name: name.trim(), onboarded: true, vibes: state.profile.vibes.length ? state.profile.vibes : ['Mixed'] });
      router.replace('/');
      return;
    }
    state.setProfile({ name: name.trim() });
    router.replace({ pathname: '/setup', params: { onboarding: '1', next: 'add' } });
  }

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
    <StatusBar style="light" />
    <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
      <View style={[styles.cover, { minHeight: Math.min(520, Math.max(285, (height - insets.bottom) * 0.50)), paddingTop: insets.top + 18 }]}>
        <Image alt="" accessible={false} source={reduced ? referenceImages.intro : wardrobe} placeholder={referenceImages.intro}
          contentFit="cover" placeholderContentFit="cover" autoplay={!reduced} cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs><LinearGradient id="coverShade" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor={Y.ink} stopOpacity={0.46} />
            <Stop offset="0.32" stopColor={Y.ink} stopOpacity={0.04} />
            <Stop offset="0.52" stopColor={Y.ink} stopOpacity={0.1} />
            <Stop offset="0.71" stopColor={Y.ink} stopOpacity={0.84} />
            <Stop offset="1" stopColor={Y.ink} stopOpacity={1} />
          </LinearGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#coverShade)" />
        </Svg>
        <View style={styles.brand}>
          <View style={styles.mark}><Glyph name="closet" size={22} /></View>
          <Label size={16} color={Y.white} style={{ fontFamily: Y.medium }}>Closet Roulette</Label>
        </View>
        <Arrival delay={60} style={styles.headline}>
          <Label size={50} color={Y.white} style={styles.display}>Get dressed</Label>
          <Label size={50} color={Y.yellow} style={[styles.display, { fontFamily: Y.serifItalic }]}>in ten seconds.</Label>
        </Arrival>
      </View>

      <Arrival delay={120} style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 18) }]}>
        <Label size={17} color={Y.ink} style={styles.intro}>Daily outfits from your own clothes, matched to the weather and your taste.</Label>
        <View style={styles.field}>
          <Label size={14} style={{ fontFamily: Y.medium }}>First name <Label size={13} color={Y.grey}>(optional)</Label></Label>
          <TextInput value={name} onChangeText={setName} placeholder="Your first name" placeholderTextColor={Y.grey}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            autoCapitalize="words" autoComplete="given-name" autoCorrect={false} maxLength={40} returnKeyType="go"
            onSubmitEditing={() => begin(false)} accessibilityLabel="Your first name" style={[styles.input, focused && styles.focused]} />
        </View>
        <Action accent arrow label="Create my closet" onPress={() => begin(false)} />
        <Pressable accessibilityRole="button" accessibilityLabel="Try it with a sample closet" onPress={() => begin(true)}
          style={({ pressed }) => [styles.sample, pressed && { opacity: 0.6 }]}>
          <Label size={15} style={{ fontFamily: Y.medium }}>Try the sample closet</Label><Glyph name="arrow" size={16} />
        </Pressable>
        <View style={styles.private}>
          <Glyph name="lock" size={14} color={Y.grey} /><Label size={12} color={Y.grey} style={{ flexShrink: 1 }}>Your closet stays on this device. No account needed.</Label>
        </View>
      </Arrival>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Y.white },
  content: { flexGrow: 1 },
  cover: { backgroundColor: Y.ink, overflow: 'hidden', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 20, gap: 24 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  mark: { width: 32, height: 32, borderRadius: 10, backgroundColor: Y.yellow, alignItems: 'center', justifyContent: 'center' },
  headline: { alignItems: 'flex-start' },
  display: { fontFamily: Y.serif, lineHeight: 53 },
  panel: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, backgroundColor: Y.white },
  intro: { lineHeight: 24, marginBottom: 16 },
  field: { gap: 8, marginBottom: 16 },
  input: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 13, borderWidth: 1, borderColor: Y.outline, backgroundColor: Y.white, fontFamily: Y.font, fontSize: 16, color: Y.ink },
  focused: { borderColor: Y.ink, borderWidth: 2, paddingHorizontal: 15 },
  sample: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  private: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7, paddingTop: 12, marginTop: 'auto', borderTopWidth: 1, borderColor: Y.line },
});
