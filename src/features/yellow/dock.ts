import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height of the floating tab bar. */
export const DOCK_HEIGHT = 68;

/**
 * Where the floating tab bar sits, and how much room a tab screen leaves under
 * its content so the last row can scroll clear of the bar.
 */
export function useDock() {
  const { bottom: inset } = useSafeAreaInsets();
  // The iPhone home indicator is short, so the bar can dip into its safe area.
  // Android's navigation buttons fill theirs.
  const bottom = Platform.OS === 'ios' ? Math.max(12, inset - 10) : inset + 12;
  return { bottom, clearance: bottom + DOCK_HEIGHT + 20 };
}
