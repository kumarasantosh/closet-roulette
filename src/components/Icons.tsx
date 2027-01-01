// Thin rounded line icons, drawn to match the doodle style.
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type P = { size?: number; color: string; stroke?: number };

export const DiceIcon = ({ size = 24, color, stroke = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={3.5} y={3.5} width={17} height={17} rx={4.5} stroke={color} strokeWidth={stroke} />
    <Circle cx={8.5} cy={8.5} r={1.4} fill={color} />
    <Circle cx={15.5} cy={15.5} r={1.4} fill={color} />
    <Circle cx={12} cy={12} r={1.4} fill={color} />
  </Svg>
);
export const HangerIcon = ({ size = 24, color, stroke = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 9.5 V8.6 C12 7.8 12.6 7.4 13.2 7 C14 6.5 14.3 5.8 14 5 C13.6 4 12.2 3.7 11.3 4.3 C10.8 4.6 10.6 5.1 10.6 5.6" stroke={color} strokeWidth={stroke} strokeLinecap="round" />
    <Path d="M12 9.5 L3.2 16.2 C2.5 16.8 2.9 18 3.8 18 H20.2 C21.1 18 21.5 16.8 20.8 16.2 Z" stroke={color} strokeWidth={stroke} strokeLinejoin="round" />
  </Svg>
);
export const CalendarIcon = ({ size = 24, color, stroke = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={3.5} y={5} width={17} height={15.5} rx={3.5} stroke={color} strokeWidth={stroke} />
    <Path d="M3.5 10 H20.5 M8 3 V6.5 M16 3 V6.5" stroke={color} strokeWidth={stroke} strokeLinecap="round" />
  </Svg>
);
export const UserIcon = ({ size = 24, color, stroke = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={8.5} r={4} stroke={color} strokeWidth={stroke} />
    <Path d="M4.5 20 C5.5 15.8 8.5 14 12 14 C15.5 14 18.5 15.8 19.5 20" stroke={color} strokeWidth={stroke} strokeLinecap="round" />
  </Svg>
);
export const LockIcon = ({ size = 18, color, stroke = 2, open }: P & { open?: boolean }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={5} y={10.5} width={14} height={10} rx={2.5} stroke={color} strokeWidth={stroke} />
    <Path d={open ? 'M8.5 10.5 V7.5 C8.5 5.3 10 4 12 4 C13.6 4 14.8 4.8 15.3 6' : 'M8.5 10.5 V7.5 C8.5 5.3 10 4 12 4 C14 4 15.5 5.3 15.5 7.5 V10.5'} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
  </Svg>
);
export const PlusIcon = ({ size = 22, color, stroke = 2.4 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 5 V19 M5 12 H19" stroke={color} strokeWidth={stroke} strokeLinecap="round" />
  </Svg>
);
export const SearchIcon = ({ size = 20, color, stroke = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={10.5} cy={10.5} r={6} stroke={color} strokeWidth={stroke} />
    <Path d="M15 15 L20 20" stroke={color} strokeWidth={stroke} strokeLinecap="round" />
  </Svg>
);
export const CloseIcon = ({ size = 20, color, stroke = 2.2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M6 6 L18 18 M18 6 L6 18" stroke={color} strokeWidth={stroke} strokeLinecap="round" />
  </Svg>
);
export const ChevronIcon = ({ size = 18, color, stroke = 2.2, dir = 'right' }: P & { dir?: 'left' | 'right' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d={dir === 'right' ? 'M9 5 L16 12 L9 19' : 'M15 5 L8 12 L15 19'} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
export const FlameIcon = ({ size = 22, color, fill = 'none', stroke = 2 }: P & { fill?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 21 C7.5 21 5 18 5 14.5 C5 10.5 8.5 9 9 5.5 C11.5 7 12 9 11.8 10.8 C13.5 10 14.5 8 14.3 5 C17.5 7.5 19 11 19 14.5 C19 18 16.5 21 12 21 Z" fill={fill} stroke={color} strokeWidth={stroke} strokeLinejoin="round" />
  </Svg>
);
export const BubbleIcon = ({ size = 16, color, stroke = 1.8 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={9} cy={13} r={6} stroke={color} strokeWidth={stroke} />
    <Circle cx={17} cy={7} r={3.5} stroke={color} strokeWidth={stroke} />
    <Circle cx={18} cy={17} r={2} stroke={color} strokeWidth={stroke} />
  </Svg>
);
export const UmbrellaIcon = ({ size = 18, color, stroke = 2, open = true }: P & { open?: boolean }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    {open ? (
      <Path d="M3 12 C3 7 7 3.5 12 3.5 C17 3.5 21 7 21 12 C19.5 10.8 18 10.8 16.5 12 C15 10.8 13.5 10.8 12 12 C10.5 10.8 9 10.8 7.5 12 C6 10.8 4.5 10.8 3 12 Z" stroke={color} strokeWidth={stroke} strokeLinejoin="round" />
    ) : (
      <Path d="M12 3.5 L9.5 12 L14.5 12 Z" stroke={color} strokeWidth={stroke} strokeLinejoin="round" />
    )}
    <Path d="M12 12 V18.5 C12 20 13.8 20.5 14.5 19.2" stroke={color} strokeWidth={stroke} strokeLinecap="round" />
  </Svg>
);
export const CameraIcon = ({ size = 22, color, stroke = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M4 8 H7.5 L9 5.5 H15 L16.5 8 H20 V18.5 H4 Z" stroke={color} strokeWidth={stroke} strokeLinejoin="round" />
    <Circle cx={12} cy={13} r={3.5} stroke={color} strokeWidth={stroke} />
  </Svg>
);
export const GalleryIcon = ({ size = 22, color, stroke = 2 }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x={3.5} y={4.5} width={17} height={15} rx={3} stroke={color} strokeWidth={stroke} />
    <Path d="M3.5 16 L9 11 L13 15 L15.5 12.5 L20.5 17" stroke={color} strokeWidth={stroke} strokeLinejoin="round" />
    <Circle cx={15.5} cy={8.5} r={1.5} fill={color} />
  </Svg>
);
