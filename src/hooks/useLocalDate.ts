import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { today } from '../domain/dates';

/** Keep an open screen on the current local day, including after midnight. */
export function useLocalDate() {
  const [date, setDate] = useState(today);
  useEffect(() => {
    const refresh = () => setDate(today());
    const timer = setInterval(refresh, 30_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  return date;
}
