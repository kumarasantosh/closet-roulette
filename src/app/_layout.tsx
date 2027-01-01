import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Jost_300Light } from '@expo-google-fonts/jost/300Light';
import { Jost_400Regular } from '@expo-google-fonts/jost/400Regular';
import { Jost_500Medium } from '@expo-google-fonts/jost/500Medium';
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif/400Regular';
import { InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif/400Regular_Italic';
import { ThemeProvider, useTheme } from '../design/theme';
import { bandFor } from '../design/tokens';
import { useStore } from '../store/store';
import { useWeatherSync } from '../hooks/useWeather';
import { preloadSprites } from '../features/yellow/SpritePlayer';
import { preloadSfx, setSoundEnabled } from '../sound/sfx';
import { setHapticsEnabled } from '../sound/feedback';
import { today } from '../domain/dates';
import { startWidgetSync } from '../features/widget';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Jost_300Light, Jost_400Regular, Jost_500Medium, InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic });
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  useEffect(() => {
    preloadSfx();
    void preloadSprites().catch(() => undefined);
    return useStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);

  const w = useStore((s) => s.weather[today()]);
  const band = w ? bandFor(w.feels, w.rain) : 'butter';

  if (!fontsLoaded || !hydrated) return null;
  return (
    <GestureHandlerRootView style={[{ flex: 1 }, Platform.OS === 'web' && { width: '100%', maxWidth: 390, alignSelf: 'center' }]}>
      <SafeAreaProvider>
        <ThemeProvider band={band}>
          <Shell />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Shell() {
  const pathname = usePathname();
  const theme = useTheme();
  const sound = useStore((s) => s.profile.sound);
  const haptics = useStore((s) => s.profile.haptics);
  useWeatherSync();

  useEffect(() => setSoundEnabled(sound), [sound]);
  // Cover a missed day with an earned freeze (or a paused streak) once per open.
  useEffect(() => {
    useStore.getState().reconcile();
  }, []);
  // Keep the home-screen widget showing today's pick.
  useEffect(() => startWidgetSync(), []);
  useEffect(() => setHapticsEnabled(haptics), [haptics]);
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: theme.paper }}>
      <StatusBar style={pathname === '/unlock' || pathname === '/onboarding' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.paper }, animation: 'fade' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="item/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="add" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="unlock" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="setup" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="taste" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="recap" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="day/[date]" options={{ animation: 'slide_from_right' }} />
      </Stack>

    </View>
  );
}
