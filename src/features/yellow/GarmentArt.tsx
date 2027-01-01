// The neutral render and its vector fallback share one silhouette.
import { TintedGarment } from './TintedGarment';
import { figures } from './renders';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { CATEGORY, COLOR, type GarmentKind } from '../../domain/catalog';
import type { Item } from '../../domain/types';
import { Y } from './design';

type Shape = { d: string; detail?: string; circles?: [number, number, number][] };

const LONG_SLEEVE = 'M32 16 L43 12 Q50 20 57 12 L68 16 L84 26 L92 74 L80 77 L72 42 L72 88 L28 88 L28 42 L20 77 L8 74 L16 26 Z';
const OPEN_FRONT = 'M43 12 L50 34 L57 12 M50 34 V88';
const TROUSERS = 'M28 10 H72 L76 90 H56 L50 36 L44 90 H24 Z';
const LOW_SHOE = 'M10 62 Q10 50 20 48 L34 46 Q44 58 60 60 Q82 62 90 70 V78 H10 Z';

const SHAPES: Record<GarmentKind, Shape> = {
  tee: { d: 'M30 18 L42 14 Q50 22 58 14 L70 18 L88 32 L78 46 L70 40 V86 H30 V40 L22 46 L12 32 Z' },
  tank: { d: 'M36 12 H42 Q50 28 58 12 H64 L66 34 Q68 40 72 44 V88 H28 V44 Q32 40 34 34 Z' },
  shirt: { d: LONG_SLEEVE, detail: 'M43 12 L50 22 L57 12 M50 22 V88' },
  kurta: { d: 'M32 12 L43 8 Q50 16 57 8 L68 12 L84 22 L90 66 L79 69 L72 38 L76 94 H24 L28 38 L21 69 L10 66 L16 22 Z', detail: 'M50 14 V40' },
  sweater: { d: LONG_SLEEVE, detail: 'M28 82 H72 M43 12 Q50 22 57 12' },
  hoodie: { d: LONG_SLEEVE, detail: 'M40 14 Q50 34 60 14 M38 62 H62 V76 H38 Z' },
  cardigan: { d: LONG_SLEEVE, detail: OPEN_FRONT },
  blazer: { d: LONG_SLEEVE, detail: 'M43 12 L50 44 L57 12 M50 44 V88' },
  jacket: { d: LONG_SLEEVE, detail: OPEN_FRONT },
  coat: { d: 'M32 10 L43 6 Q50 14 57 6 L68 10 L84 20 L92 70 L80 73 L72 38 V96 H28 V38 L20 73 L8 70 L16 20 Z', detail: 'M43 6 L50 30 L57 6 M50 30 V96' },
  trousers: { d: TROUSERS, detail: 'M28 18 H72' },
  jeans: { d: TROUSERS, detail: 'M28 18 H72 M36 18 Q36 28 28 28 M64 18 Q64 28 72 28' },
  joggers: { d: 'M28 10 H72 L74 84 H58 L50 36 L42 84 H26 Z', detail: 'M26 84 H42 M58 84 H74 M28 18 H72' },
  shorts: { d: 'M26 24 H74 L80 68 H56 L50 46 L44 68 H20 Z', detail: 'M26 32 H74' },
  skirt: { d: 'M34 20 H66 L82 82 H18 Z', detail: 'M34 28 H66' },
  dress: { d: 'M38 8 H44 Q50 18 56 8 H62 L64 34 L58 42 L80 92 H20 L42 42 L36 34 Z' },
  jumpsuit: { d: 'M36 8 H44 Q50 18 56 8 H64 L66 40 L74 92 H56 L50 54 L44 92 H26 L34 40 Z', detail: 'M35 40 H65' },
  sneakers: { d: LOW_SHOE, detail: 'M10 70 H90 M36 50 L42 56 M42 49 L48 56' },
  shoes: { d: LOW_SHOE, detail: 'M10 70 H90' },
  boots: { d: 'M28 14 H52 V50 Q70 56 84 66 Q90 70 90 80 H24 Z', detail: 'M24 72 H90' },
  sandals: { d: 'M10 68 H90 V76 H10 Z', detail: 'M24 68 Q38 40 56 68 M52 68 Q62 50 78 68' },
  heels: { d: 'M14 44 Q30 52 44 62 Q60 72 86 72 L90 78 H60 L44 70 L26 62 L24 86 H18 Z' },
  cap: { d: 'M18 62 Q18 30 50 30 Q78 30 80 58 L94 64 Q94 70 86 70 H18 Z', detail: 'M50 30 V24' },
  scarf: { d: 'M30 20 Q50 34 70 20 L74 30 Q62 42 58 44 L62 88 H46 L44 46 Q34 40 26 30 Z', detail: 'M46 80 H62' },
  sunglasses: { d: 'M46 50 Q50 46 54 50', circles: [[32, 52, 14], [68, 52, 14]] },
  bag: { d: 'M24 40 H76 L82 86 H18 Z', detail: 'M36 40 Q36 18 50 18 Q64 18 64 40' },
};

export function GarmentArt({ item, style }: { item: Item; style?: StyleProp<ViewStyle> }) {
  const shape = SHAPES[CATEGORY[item.category]?.art ?? 'tee'];
  const fill = COLOR[item.colors[0]]?.hex ?? Y.grey;
  const second = item.pattern !== 'plain' ? COLOR[item.colors[1] ?? '']?.hex : undefined;
  const edge = 'rgba(23,19,14,0.22)';
  const asset = figures[item.category];
  const fallback = (
    <Svg width="72%" height="72%" viewBox="0 0 100 100">
      {shape.circles?.map(([cx, cy, r]) => <Circle key={cx} cx={cx} cy={cy} r={r} fill={fill} stroke={edge} strokeWidth={1.5} />)}
      <Path d={shape.d} fill={shape.circles ? 'none' : fill} stroke={edge} strokeWidth={1.5} strokeLinejoin="round" />
      {shape.detail && <Path d={shape.detail} fill="none" stroke={second ?? edge} strokeWidth={second ? 2.5 : 1.5} strokeLinecap="round" strokeLinejoin="round" />}
    </Svg>
  );
  return <View accessibilityLabel={item.name} style={[{ flex: 1, backgroundColor: Y.tile, alignItems: 'center', justifyContent: 'center' }, style]}>
    {asset ? <TintedGarment asset={asset} color={fill}>{fallback}</TintedGarment> : fallback}
  </View>;
}
