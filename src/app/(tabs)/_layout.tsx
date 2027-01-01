import { Pressable, StyleSheet, View } from 'react-native';
import { Redirect, router, Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/build/react-navigation/bottom-tabs/types';
import { useStore } from '../../store/store';
import { Glyph, Label, type GlyphName } from '../../features/yellow/ui';
import { SelectionRail } from '../../features/yellow/SelectionRail';
import { Y } from '../../features/yellow/design';
import { DOCK_HEIGHT, useDock } from '../../features/yellow/dock';
import { cue } from '../../sound/feedback';

export default function TabsLayout() {
  const onboarded = useStore((s) => s.profile.onboarded);
  if (!onboarded) return <Redirect href="/onboarding" />;
  return <Tabs tabBar={(props) => <Dock {...props} />} screenOptions={{ headerShown: false, animation: 'fade', freezeOnBlur: true, lazy: true, sceneStyle: { backgroundColor: Y.white } }}>
    <Tabs.Screen name="index" options={{ title: 'Home' }} />
    <Tabs.Screen name="closet" options={{ title: 'Closet' }} />
    <Tabs.Screen name="diary" options={{ title: 'Streak' }} />
    <Tabs.Screen name="me" options={{ title: 'Profile' }} />
  </Tabs>;
}

const TABS: { route: string; label: string; glyph: GlyphName }[] = [
  { route: 'index', label: 'Home', glyph: 'home' },
  { route: 'closet', label: 'Closet', glyph: 'closet' },
  { route: 'add', label: 'Add', glyph: 'plus' },
  { route: 'diary', label: 'Streak', glyph: 'flame' },
  { route: 'me', label: 'You', glyph: 'user' },
];

/** A bar that floats over the screens; each tab leaves `useDock().clearance` under its content. */
function Dock({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { bottom } = useDock();
  const current = state.routes[state.index].name;
  return <View pointerEvents="box-none" style={[styles.float, { bottom }]}><View style={styles.dock}>
    <SelectionRail index={TABS.findIndex((t) => t.route === current)} count={TABS.length} color={Y.yellow} radius={26} style={{ flex: 1 }}>
      {TABS.map((tab) => {
        const add = tab.route === 'add';
        const active = tab.route === current;
        const route = state.routes.find((r) => r.name === tab.route);
        function press() {
          if (add) { cue('button'); router.push('/add'); return; }
          if (!route) return;
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!active && !event.defaultPrevented) { cue('chip'); navigateToTab(route.key); }
        }
        return <Pressable key={tab.route} accessibilityRole={add ? 'button' : 'tab'}
          accessibilityLabel={add ? 'Add clothes' : tab.label} accessibilityState={add ? undefined : { selected: active }}
          onPress={press} onLongPress={route ? () => emitter.emit({ type: 'tabLongPress', target: route.key }) : undefined}
          style={({ pressed }) => [styles.tab, pressed && { opacity: 0.65 }]}>
          <View style={[styles.icon, add && styles.add]}><Glyph name={tab.glyph} size={22} color={add ? Y.white : active ? Y.ink : Y.grey} /></View>
          <Label size={12} color={active || add ? Y.ink : Y.grey} style={{ fontFamily: Y.medium }}>{tab.label}</Label>
        </Pressable>;
      })}
    </SelectionRail>
  </View></View>;
}

const styles = StyleSheet.create({
  float: { position: 'absolute', left: 0, right: 0, paddingHorizontal: Y.gutter, alignItems: 'center' },
  dock: {
    width: '100%', maxWidth: 440, height: DOCK_HEIGHT, padding: 6, borderRadius: DOCK_HEIGHT / 2,
    backgroundColor: Y.white, borderWidth: 1, borderColor: Y.line,
    boxShadow: '0 10px 28px rgba(23,19,14,0.20)',
  },
  tab: { flex: 1, minHeight: 52, gap: 2, paddingVertical: 2, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 38, height: 28, alignItems: 'center', justifyContent: 'center' },
  add: { borderRadius: 14, backgroundColor: Y.ink },
});
