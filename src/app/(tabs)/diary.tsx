import { useVisibleOutfits } from '../../hooks/useVisibleOutfits';
import { useLocalDate } from '../../hooks/useLocalDate';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store/store';
import { streakOf } from '../../domain/engine';
import { addDays, DAY_SHORT, daysBetween, MONTH_LONG, parseYmd, stampDate, weekday } from '../../domain/dates';
import { weekKey } from '../../domain/habit';
import { cue } from '../../sound/feedback';
import { Illustration, Action, Arrival, Glyph, Header, Label, Photo } from '../../features/yellow/ui';
import { Y } from '../../features/yellow/design';
import { useDock } from '../../features/yellow/dock';
import { wearReward } from '../../domain/rewards';

export default function Streak() {
  const insets = useSafeAreaInsets();
  const dock = useDock();
  const items = useStore((s) => s.items);
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const [bonusOpen, setBonusOpen] = useState(false);
  const date = useLocalDate();
  const outfits = useVisibleOutfits(date);
  const streak = streakOf(outfits, date, profile.frozenDays);
  const worn = outfits.filter((o) => o.state === 'worn').sort((a, b) => b.date.localeCompare(a.date));
  const week = weekKey(date);
  const monthStart = `${date.slice(0, 7)}-01`;
  const monthDays = Array.from({ length: 31 }, (_, k) => addDays(monthStart, k)).filter((d) => d.slice(0, 7) === date.slice(0, 7));
  const wornDates = new Set(worn.map((o) => o.date));
  const thisWeek = worn.filter((o) => weekKey(o.date) === week);
  const chips = thisWeek.reduce((n, o) => n + wearReward(o, outfits, items).chips, 0);
  const claimed = profile.weeklyBonuses?.includes(week);
  const canClaim = thisWeek.length >= 7;
  const bonus = claimed ? 100 : 0;
  return <View style={{ flex: 1, backgroundColor: Y.white }}>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: Math.max(insets.top + 8, Y.gutter), paddingBottom: dock.clearance }}>
      <Header title="My streak" subtitle={`${streak} ${streak === 1 ? 'day' : 'days'} in a row`}>
        <View style={styles.flame}><Glyph name="flame" size={24} color={streak ? Y.flameDeep : Y.grey} /></View>
      </Header>
      <Arrival style={styles.calendar}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <Label size={18} style={{ fontFamily: Y.medium }}>{MONTH_LONG[parseYmd(date).getMonth()]}</Label>
          <Pressable onPress={() => router.push('/recap')} accessibilityRole="button" style={({ pressed }) => [styles.recapPill, pressed && { opacity: 0.6 }]}><Label size={14} style={{ fontFamily: Y.medium }}>Weekly recap</Label><Glyph name="arrow" size={16} /></Pressable>
        </View>
        <View style={styles.grid}>
          {DAY_SHORT.map((d) => <Label key={d} size={13} color={Y.grey} style={styles.weekday}>{d[0]}</Label>)}
          {Array.from({ length: weekday(monthStart) }, (_, k) => <View key={`b${k}`} style={styles.cell} />)}
          {monthDays.map((d) => {
            const wornDay = wornDates.has(d);
            const frozen = profile.frozenDays?.includes(d);
            const isToday = d === date;
            return <Pressable key={d} accessibilityRole="button" accessibilityState={{ disabled: !wornDay }} disabled={!wornDay} onPress={() => router.push(`/day/${d}`)} accessibilityLabel={`${d}${wornDay ? ', outfit logged' : frozen ? ', streak freeze' : ''}`} style={styles.cell}>
              <View style={[styles.dayDot, wornDay && { backgroundColor: Y.yellow }, frozen && !wornDay && { backgroundColor: '#DCEBFA' }, isToday && { borderWidth: 1.5, borderColor: Y.ink }]}><Label size={14} color={d > date ? Y.grey : Y.ink}>{parseYmd(d).getDate()}</Label></View>
            </Pressable>;
          })}
        </View>
      </Arrival>
      <View style={{ paddingTop: 20, paddingHorizontal: Y.gutter, gap: Y.sectionGap }}>
        {!!worn.length && <Label size={19} style={{ fontFamily: Y.medium }}>Recent looks</Label>}
        {worn.slice(0, 4).map((outfit, i) => {
          const piece = items.find((it) => it.id === (outfit.slots.top ?? outfit.slots.one_piece));
          const names = [outfit.slots.top ?? outfit.slots.one_piece, outfit.slots.bottom].map((id) => items.find((it) => it.id === id)?.name).filter(Boolean);
          const reward = wearReward(outfit, outfits, items);
          const title = names.join(' + ') || 'Logged outfit';
          return <Arrival key={outfit.id} delay={i * 60}>
            <Pressable accessibilityRole="button" onPress={() => router.push(`/day/${outfit.date}`)}
              accessibilityLabel={`${title} on ${outfit.date}, ${reward.label}`}
              style={({ pressed }) => [styles.historyRow, pressed && { opacity: 0.6 }]}>
              <View style={styles.photo}><Photo item={piece} /></View>
              <View style={{ flex: 1, gap: 4 }}>
                <Label size={16} lines={2} style={{ fontFamily: Y.medium }}>{title}</Label>
                <Label size={14} color={Y.grey}>{daysBetween(outfit.date, date) === 0 ? 'Today' : stampDate(outfit.date)} · {reward.label}</Label>
              </View>
              <View style={{ transform: [{ rotate: '180deg' }] }}><Glyph name="back" size={16} color={Y.grey} /></View>
            </Pressable>
          </Arrival>;
        })}
        {!worn.length && <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Illustration name="streak" size={56} /><Label size={16} style={{ flex: 1 }} color={Y.grey}>Wear your first outfit to start your streak.</Label></View>}
      </View>
      <View style={styles.bonus}>
        <View style={styles.totalRow}>
          <Label size={19} color={Y.white} style={{ fontFamily: Y.medium }}>Weekly bonus</Label>
          <Label size={14} color={Y.greyOnInk}>{Math.min(thisWeek.length, 7)} / 7 looks</Label>
        </View>
        <View style={styles.track}><View style={{ width: `${Math.min(thisWeek.length / 7, 1) * 100}%`, height: 6, borderRadius: 3, backgroundColor: Y.yellow }} /></View>
        <Label size={14} color={Y.greyOnInk}>{claimed ? 'Bonus collected. A new one starts on Monday.' : canClaim ? 'Seven looks this week. Your bonus is ready.' : `${7 - thisWeek.length} more ${thisWeek.length === 6 ? 'look' : 'looks'} this week for +100 chips.`}</Label>
        <View style={[styles.totalRow, styles.total]}>
          <Label size={15} color={Y.white}>Chips this week</Label>
          <Label size={24} color={Y.yellow} style={{ fontFamily: Y.medium }}>{chips + bonus}</Label>
        </View>
        {canClaim && !claimed && <Action accent label="Open weekly bonus" onPress={() => { cue('pop'); setBonusOpen(true); }} />}
      </View>
    </ScrollView>
    <Modal visible={bonusOpen} transparent animationType="fade" onRequestClose={() => setBonusOpen(false)}><View style={{ flex: 1, justifyContent: 'center', backgroundColor: 'rgba(23,19,14,0.5)', padding: 24 }}><View style={{ backgroundColor: Y.yellow, borderRadius: 32, padding: 28, gap: 18 }}><Label size={36} style={{ fontFamily: Y.serif }}>{claimed ? 'Bonus collected' : canClaim ? '+100 chips' : 'Keep your streak'}</Label><Label size={17}>{claimed ? 'Your weekly reward is already in your balance.' : canClaim ? 'Seven looks. A whole week of showing up.' : `${Math.max(0, 7 - thisWeek.length)} more looks this week unlock your bonus.`}</Label><Action label={canClaim && !claimed ? 'Collect bonus' : 'Got it'} onPress={() => { if (canClaim && !claimed) { setProfile({ weeklyBonuses: [...(profile.weeklyBonuses ?? []), week] }); cue('success'); } setBonusOpen(false); }} /></View></View></Modal>
  </View>;
}
const styles = StyleSheet.create({
  calendar: { marginHorizontal: Y.gutter, marginTop: 16, padding: 12, borderRadius: Y.cardRadius, backgroundColor: Y.surface },
  recapPill: { paddingHorizontal: 12, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 24, backgroundColor: Y.white, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.285714%', paddingVertical: 6, textAlign: 'center', fontFamily: Y.medium },
  cell: { minHeight: 44, width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', textAlign: 'center', paddingVertical: 3 },
  dayDot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  flame: { width: 48, height: 48, borderRadius: 22, backgroundColor: Y.surface, alignItems: 'center', justifyContent: 'center' }, historyRow: { flexDirection: 'row', alignItems: 'center', gap: 14 }, photo: { width: 68, height: 68, borderRadius: 16, backgroundColor: Y.surface, overflow: 'hidden' }, check: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  bonus: { marginHorizontal: Y.gutter, marginTop: 20, borderRadius: Y.cardRadius, backgroundColor: Y.ink, padding: 16, gap: 12 }, totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }, track: { height: 6, borderRadius: 3, backgroundColor: Y.inkLine, overflow: 'hidden' },
  total: { borderTopWidth: 1, borderColor: Y.inkLine, paddingTop: 12 },
});
