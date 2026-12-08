import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { todayAttendance, useApp } from './store';
import { Button, C, T } from './ui';

/**
 * Punch-in is compulsory: screens wrapped in this only open while the salesman is on duty
 * (punched in today and not yet punched out). `afterPunchOut` also lets the screen open once
 * the day is closed (for looking back at orders).
 */
export function DutyGate({ children, afterPunchOut = false }: { children: ReactNode; afterPunchOut?: boolean }) {
  const att = useApp(todayAttendance);
  if (att && (!att.ended_at || afterPunchOut)) return <>{children}</>;
  return (
    <View style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 12, backgroundColor: C.bg }}>
      <Text style={T.h2}>{att ? 'Your day is closed' : 'Punch in first'}</Text>
      <Text style={T.p}>{att ? 'You punched out for today. This opens again after you punch in tomorrow.' : 'Punch in on the Today screen to start your day. Your route is recorded until you punch out.'}</Text>
      {!att ? <Button title="Go to Today" onPress={() => router.navigate('/')} /> : null}
    </View>
  );
}
