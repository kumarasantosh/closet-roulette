import { ScrollView, View } from 'react-native';
import { CATEGORIES, PATTERNS, STYLES, COLORS, CATEGORY } from '../../domain/catalog';
import type { Item } from '../../domain/types';
import { Label, Pill, Switch } from '../yellow/ui';
import { Y } from '../yellow/design';

export type Tags = Pick<Item, 'name' | 'category' | 'colors' | 'pattern' | 'style' | 'warmth' | 'rainOk'>;

export function TagEditor({ tags, onChange, onDark }: { tags: Tags; onChange: (t: Partial<Tags>) => void; onDark?: boolean }) {
  const heading = (text: string) => <Label size={13} color={onDark ? Y.white : Y.grey} style={{ marginBottom: 8 }}>{text}</Label>;
  return <View style={{ gap: 16, paddingVertical: 10 }}>
    <View>{heading('Category')}<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>{CATEGORIES.map((c) => <Pill key={c.id} dark={onDark} label={c.label} selected={tags.category === c.id} onPress={() => onChange({ category: c.id, warmth: c.warmth })} />)}</ScrollView></View>
    <View>{heading('Colour · first is main')}<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{COLORS.map((c) => <Pill key={c.id} dark={onDark} label={c.label} selected={tags.colors.includes(c.id)} onPress={() => onChange({ colors: tags.colors.includes(c.id) ? tags.colors.filter((x) => x !== c.id) : [...tags.colors, c.id].slice(-3) })} />)}</View></View>
    <View>{heading('Pattern')}<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{PATTERNS.map((p) => <Pill key={p} dark={onDark} label={p} selected={tags.pattern === p} onPress={() => onChange({ pattern: p })} />)}</View></View>
    <View>{heading('Style')}<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{STYLES.map((s) => <Pill key={s} dark={onDark} label={s} selected={tags.style === s} onPress={() => onChange({ style: s })} />)}</View></View>
    <View>{heading('Warmth · light to heavy')}<View style={{ flexDirection: 'row', gap: 6 }}>{[1, 2, 3, 4, 5].map((w) => <Pill key={w} dark={onDark} label={String(w)} selected={tags.warmth === w} onPress={() => onChange({ warmth: w })} />)}</View></View>
    {['layer', 'shoes'].includes(CATEGORY[tags.category]?.slot) && <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>{heading('Rain safe')}<Switch label="Rain safe" value={tags.rainOk} onChange={(rainOk) => onChange({ rainOk })} /></View>}
  </View>;
}
