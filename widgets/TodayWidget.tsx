// Home-screen widget (spec §4.12): today's pick on the day's accent colour.
// Widget components run inside WidgetKit, not React Native: only @expo/ui
// SwiftUI views, no hooks, and no module-scope values inside the function.
import { Circle, HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type TodayWidgetProps = {
  /** e.g. "Sun 18" */
  day: string;
  temp: string;
  accent: string;
  headline: string;
  reason: string;
  pieces: { name: string; hex: string }[];
  streak: number;
  worn: boolean;
};

const TodayWidget = (props: TodayWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const ink = '#141414';
  const small = env.widgetFamily === 'systemSmall';
  const pieces = props.pieces.slice(0, small ? 3 : 4);
  return (
    <VStack
      alignment="leading"
      spacing={small ? 4 : 6}
      modifiers={[
        containerBackground(props.accent, 'widget'),
        widgetURL('closetroulette://'),
        frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }),
      ]}
    >
      <HStack spacing={6}>
        <Text modifiers={[font({ size: small ? 30 : 34, weight: 'regular', design: 'serif' }), foregroundStyle(ink)]}>{props.temp}</Text>
        <Spacer />
        <VStack alignment="trailing" spacing={0}>
          <Text modifiers={[font({ size: 11, weight: 'bold', design: 'monospaced' }), foregroundStyle(ink)]}>{props.day.toUpperCase()}</Text>
          {props.streak > 0 ? (
            <Text modifiers={[font({ size: 11, weight: 'bold', design: 'monospaced' }), foregroundStyle(ink)]}>{`🔥 ${props.streak}`}</Text>
          ) : null}
        </VStack>
      </HStack>
      <Text modifiers={[font({ size: small ? 13 : 15, weight: 'bold' }), foregroundStyle(ink), lineLimit(1)]}>
        {props.worn ? 'Worn today' : props.headline}
      </Text>
      {pieces.map((p, i) => (
        <HStack key={`${i}`} spacing={6}>
          <Circle modifiers={[foregroundStyle(p.hex), frame({ width: 10, height: 10 })]} />
          <Text modifiers={[font({ size: small ? 11 : 13, weight: 'medium' }), foregroundStyle(ink), lineLimit(1)]}>{p.name}</Text>
        </HStack>
      ))}
      {small ? null : (
        <Text modifiers={[font({ size: 12, weight: 'regular' }), foregroundStyle(ink), lineLimit(2), padding({ top: 2 })]}>{props.reason}</Text>
      )}
    </VStack>
  );
};

export default createWidget('TodayWidget', TodayWidget);
