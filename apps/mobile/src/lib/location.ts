import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Alert } from 'react-native';

import { LOCATION_TASK } from './config';
import { istDate } from './format';
import { supabase } from './supabase';
import type { Ping } from './types';

/*
 * GPS trail while a rep is on duty.
 *
 * Android runs this task in a foreground service (the "tracking" notification), even when the
 * app is closed. The task may start in a fresh JavaScript context with none of the app's
 * state loaded, so it only talks to AsyncStorage and Supabase directly: it tries to upload the
 * points and, if that fails (no signal), keeps them in a buffer that the app sends later.
 */

const BUFFER_KEY = 'otf-ping-buffer';
const MAX_BUFFER = 5000;

export async function bufferPings(pings: Ping[]) {
  if (!pings.length) return;
  const raw = await AsyncStorage.getItem(BUFFER_KEY);
  const cur: Ping[] = raw ? JSON.parse(raw) : [];
  const next = cur.concat(pings).slice(-MAX_BUFFER);
  await AsyncStorage.setItem(BUFFER_KEY, JSON.stringify(next));
}

/** Sends buffered points. Returns how many are still waiting. */
export async function flushPings(): Promise<number> {
  const raw = await AsyncStorage.getItem(BUFFER_KEY);
  const cur: Ping[] = raw ? JSON.parse(raw) : [];
  if (!cur.length) return 0;
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) return cur.length;
  for (let i = 0; i < cur.length; i += 200) {
    const batch = cur.slice(i, i + 200).map((p) => ({ ...p, rep_id: uid }));
    const { error } = await supabase.from('location_pings').upsert(batch, { onConflict: 'rep_id,recorded_at', ignoreDuplicates: true });
    if (error) {
      await AsyncStorage.setItem(BUFFER_KEY, JSON.stringify(cur.slice(i)));
      return cur.length - i;
    }
  }
  await AsyncStorage.removeItem(BUFFER_KEY);
  return 0;
}

export function toPing(loc: Location.LocationObject, source: Ping['source']): Ping {
  return {
    recorded_at: new Date(loc.timestamp).toISOString(),
    lat: Number(loc.coords.latitude.toFixed(6)),
    lng: Number(loc.coords.longitude.toFixed(6)),
    accuracy: loc.coords.accuracy ?? null,
    mocked: Boolean(loc.mocked),
    source,
  };
}

// Must be defined at module top level, and this module must be imported from the root layout.
// The working day tracking was started for. If the salesman forgets to punch out, tracking
// stops by itself once that day is over, even if the app is never opened again.
const TRACKING_DAY = 'otf-tracking-day';

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  try {
    const day = await AsyncStorage.getItem(TRACKING_DAY);
    if (day && day !== istDate()) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {});
      return;
    }
    await bufferPings(data.locations.map((l) => toPing(l, 'bg')));
    await flushPings();
  } catch {
    // keep quiet: the buffer is retried on the next update or when the app opens
  }
});

/** Asks for "while using" and then "all the time" location. Returns false if the rep refused. */
export async function ensureLocationPermission(background: boolean): Promise<boolean> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') {
    Alert.alert('Location needed', 'Only Truth Field needs your location to mark attendance and check in at outlets. Allow it in Settings → Apps → Only Truth Field → Permissions.');
    return false;
  }
  if (!background) return true;
  const bgNow = await Location.getBackgroundPermissionsAsync();
  if (bgNow.status === 'granted') return true;
  await new Promise<void>((resolve) =>
    Alert.alert(
      'Allow location "all the time"',
      'Your route is recorded only while you are on duty (between punch-in and punch-out). On the next screen choose "Allow all the time".',
      [{ text: 'Continue', onPress: () => resolve() }],
    ),
  );
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') {
    return false;
  }
  return true;
}

export async function startTracking(intervalSeconds: number) {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) {
    // Already running. Phones updated from an older app version may still be tracking with the
    // old battery-saving setting (accurate to only ~100 m): restart those with the new one.
    // Also restart those that only sent a point after moving 50 m (no points while standing).
    const opts = await TaskManager.getTaskOptionsAsync<{ accuracy?: number; distanceInterval?: number }>(LOCATION_TASK).catch(() => null);
    if (opts?.accuracy === Location.Accuracy.High && opts?.distanceInterval === 0) {
      await AsyncStorage.setItem(TRACKING_DAY, istDate());
      return;
    }
    await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {});
  }
  await AsyncStorage.setItem(TRACKING_DAY, istDate());
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    // High = real GPS (about 5-20 m outdoors). "Balanced" used Wi-Fi/mobile towers and was often
    // only accurate to ~100 m, so many points were thrown away when counting kilometres.
    accuracy: Location.Accuracy.High,
    timeInterval: Math.max(30, intervalSeconds) * 1000,
    // a point every interval even when standing still: a long gap on the dashboard then really
    // means the phone stopped sending (switched off, battery saver), not that he was at a shop.
    // The kilometre count ignores the small jitter of standing still.
    distanceInterval: 0,
    deferredUpdatesInterval: Math.max(30, intervalSeconds) * 1000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'On duty',
      notificationBody: 'Only Truth Field is recording your route until you punch out.',
      notificationColor: '#c8295f',
    },
  });
}

export async function stopTracking() {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

/** One good fix for check-in / attendance. Falls back to the last known position after 15 s. */
export async function currentPosition(): Promise<Location.LocationObject | null> {
  try {
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((r) => setTimeout(() => r(null), 15000)),
    ]);
    if (fix) return fix;
  } catch {
    // fall through
  }
  return Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
}
