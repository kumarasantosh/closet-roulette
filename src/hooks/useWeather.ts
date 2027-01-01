import { useCallback, useEffect } from 'react';
import * as Location from 'expo-location';
import { useStore } from '../store/store';
import { fallbackWeek, fetchForecast } from '../domain/weather';
import { today } from '../domain/dates';
import type { DayWeather } from '../domain/types';

const STALE_MS = 45 * 60 * 1000;

/** Keeps a 7-day forecast in the store. Falls back to cache, then to a mild default week. */
export function useWeatherSync(auto = true) {
  const setWeather = useStore((s) => s.setWeather);
  const setProfile = useStore((s) => s.setProfile);

  const refresh = useCallback(async (force = false) => {
    const s = useStore.getState();
    if (!force && s.weatherFetchedAt && Date.now() - s.weatherFetchedAt < STALE_MS && s.weather[today()]?.source === 'live') return;
    let loc = s.profile.location;
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.granted) {
        const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
        if (pos) {
          loc = { lat: pos.coords.latitude, lon: pos.coords.longitude };
          try {
            const [place] = await Location.reverseGeocodeAsync({ latitude: loc.lat, longitude: loc.lon });
            if (place?.city) loc.city = place.city;
          } catch {}
          setProfile({ location: loc });
        }
      }
    } catch {}
    if (loc) {
      try {
        const w = await fetchForecast(loc.lat, loc.lon);
        setWeather(w);
        return;
      } catch {}
    }
    // Offline / no location: keep cached live days, fill the gaps with the default week.
    const cached = useStore.getState().weather;
    const fb = fallbackWeek();
    const merged: Record<string, DayWeather> = {};
    for (const [d, w] of Object.entries(fb)) merged[d] = cached[d] ? { ...cached[d], source: cached[d].source === 'live' ? 'cached' : cached[d].source } : w;
    setWeather(merged);
  }, [setWeather, setProfile]);

  useEffect(() => {
    if (auto) refresh();
  }, [refresh, auto]);

  return refresh;
}

export function useDayWeather(date: string): DayWeather | undefined {
  return useStore((s) => s.weather[date]);
}
