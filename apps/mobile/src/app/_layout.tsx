import '@/lib/location'; // registers the background GPS task; must load before anything else runs

import NetInfo from '@react-native-community/netinfo';
import type { Session } from '@supabase/supabase-js';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useApp } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/ui';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const hydrated = useApp((s) => s.hydrated);

  useEffect(() => {
    void useApp.getState().hydrate();
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Send queued work whenever the app comes to the front, the network returns, or every 2 minutes.
  useEffect(() => {
    if (!session || !hydrated) return;
    const sync = () => void useApp.getState().sync();
    sync();
    const a = AppState.addEventListener('change', (st) => st === 'active' && sync());
    const n = NetInfo.addEventListener((st) => st.isConnected && sync());
    const t = setInterval(sync, 120_000);
    return () => {
      a.remove();
      n();
      clearInterval(t);
    };
  }, [session, hydrated]);

  const ready = session !== undefined && hydrated;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerTintColor: C.ink, headerStyle: { backgroundColor: C.panel }, contentStyle: { backgroundColor: C.bg }, headerTitleStyle: { fontWeight: '800' } }}>
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="outlet/[id]" options={{ title: 'Outlet' }} />
          <Stack.Screen name="order/[id]" options={{ title: 'New order', presentation: 'modal' }} />
          <Stack.Screen name="targets" options={{ title: 'Targets' }} />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
