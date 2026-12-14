import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { inr, istDate, istWeekday, time } from '@/lib/format';
import { activeVisit, todayAttendance, todayVisits, useApp } from '@/lib/store';
import { Progress } from '@/lib/target-ui';
import { buildTree } from '@/lib/targets';
import { supabase } from '@/lib/supabase';
import type { Retailer, Visit } from '@/lib/types';
import { Button, C, Card, Chip, Pill, T } from '@/lib/ui';

const DATE = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });

export default function Today() {
  const st = useApp();
  const [beatId, setBeatId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const att = todayAttendance(st);
  const visits = todayVisits(st);
  const act = activeVisit(st);
  const wd = istWeekday();
  const todayBeat = st.beats.find((b) => b.days.includes(wd));
  const beat = st.beats.find((b) => b.id === beatId) ?? todayBeat ?? st.beats[0];
  // this week's target (shown once the app has synced targets and the person has some)
  const targetNode = useMemo(() => {
    if (!st.targets || !st.me) return null;
    const n = buildTree(st.targets.people, st.targets.rows).find((x) => x.person.id === st.me!.id);
    return n && (n.all.effValueTarget || n.all.casesTarget || n.all.valueAchieved) ? n : null;
  }, [st.targets, st.me]);

  const outlets = useMemo(
    () =>
      st.retailers
        .filter((r) => r.beat_id === beat?.id)
        .sort((a, b) => Number(a.status === 'pending') - Number(b.status === 'pending') || a.name.localeCompare(b.name)),
    [st.retailers, beat?.id],
  );
  const live = outlets.filter((o) => o.status === 'active');
  const vmap = new Map(visits.map((v) => [v.retailer_id, v]));
  const done = live.filter((o) => vmap.has(o.id)).length;
  const myOrders = st.orders.filter((o) => o.order_date === istDate() && o.status !== 'rejected' && o.status !== 'cancelled');
  const value = myOrders.reduce((s, o) => s + o.total, 0);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const signOut = () =>
    Alert.alert('Sign out?', st.outbox.length ? `${st.outbox.length} items have not reached the server yet and will be lost.` : 'You can sign in again with your mobile number and PIN.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await useApp.getState().clear();
          await supabase.auth.signOut();
        },
      },
    ]);

  const hr = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()));
  const first = st.me?.name.split(' ')[0] ?? '';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={st.syncing} onRefresh={() => void st.sync()} />}>
        <View style={s.hero}>
          {!att ? (
            <>
              <Text style={s.heroSm}>{DATE.format(new Date())}</Text>
              <Text style={s.heroH}>Good {hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'evening'}{first ? `, ${first}` : ''}</Text>
              <Text style={s.heroP}>
                Today&apos;s beat: <Text style={{ fontWeight: '800' }}>{todayBeat?.name ?? 'none scheduled'}</Text>
              </Text>
              <Button title="Punch in" kind="light" busy={busy} onPress={() => run(st.startDay)} style={{ marginTop: 14 }} />
              <Text style={[s.heroSm, { marginTop: 8 }]}>Compulsory before you start work. Marks attendance and records your route until you punch out.</Text>
            </>
          ) : (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.heroSm}>
                    {att.ended_at ? 'Punched out' : 'On duty'} · {time(att.started_at)}
                    {att.ended_at ? ` – ${time(att.ended_at)}` : ''}
                  </Text>
                  <Text style={s.heroH}>
                    {done} of {live.length} outlets
                  </Text>
                </View>
                {!att.ended_at ? <Button title="Punch out" kind="light" busy={busy} onPress={() => run(st.endDay)} /> : null}
              </View>
              <View style={s.bar}>
                <View style={[s.barFill, { width: `${live.length ? Math.round((done / live.length) * 100) : 0}%` }]} />
              </View>
              <View style={{ flexDirection: 'row', gap: 24, marginTop: 12 }}>
                <Stat n={String(myOrders.length)} l="orders" />
                <Stat n={inr(value)} l="order value" />
                <Stat n={String(visits.length)} l="visits" />
                {att.ended_at ? <Stat n={att.km != null ? `${Number(att.km).toFixed(1)} km` : '…'} l={att.km != null ? 'travelled' : 'km after sync'} /> : null}
              </View>
            </>
          )}
        </View>

        {st.outbox.length || st.syncError ? (
          <Card tone="warn">
            <Text style={T.b}>{st.outbox.length ? `${st.outbox.length} item${st.outbox.length > 1 ? 's' : ''} waiting to send` : 'Sync problem'}</Text>
            {st.syncError ? <Text style={T.sm}>{st.syncError}</Text> : null}
          </Card>
        ) : null}

        {st.failed.map((f) => (
          <Card key={f.qid} tone="warn">
            <Text style={T.b}>Could not save {f.op.kind === 'retailer' ? `outlet "${f.op.row.name}"` : f.op.kind}</Text>
            <Text style={T.sm}>{f.error}</Text>
            <Pressable onPress={() => st.dismissFailed(f.qid)} style={{ marginTop: 6 }}>
              <Text style={{ color: C.brand, fontWeight: '800' }}>Dismiss</Text>
            </Pressable>
          </Card>
        ))}

        {act ? (
          <Pressable onPress={() => router.push(`/outlet/${act.retailer_id}`)}>
            <Card tone="ok">
              <Text style={T.p}>
                Checked in at <Text style={{ fontWeight: '800' }}>{st.retailers.find((r) => r.id === act.retailer_id)?.name ?? 'outlet'}</Text> since {time(act.checkin_at)}.
              </Text>
              <Text style={[T.sm, { color: C.ok, fontWeight: '800', marginTop: 4 }]}>Tap to punch the order or check out</Text>
            </Card>
          </Pressable>
        ) : null}

        {targetNode ? (
          <Pressable onPress={() => router.push('/targets')}>
            <Card style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={T.b}>This week&apos;s target</Text>
                <Text style={{ color: C.brand, fontWeight: '800' }}>Details</Text>
              </View>
              <Progress label="My sales (₹, delivered)" done={targetNode.own.valueAchieved} target={targetNode.own.effValueTarget || null} money />
              {targetNode.below ? (
                <Progress label={`Team of ${targetNode.below + 1} (₹)`} done={targetNode.all.valueAchieved} target={targetNode.all.effValueTarget || null} money />
              ) : null}
            </Card>
          </Pressable>
        ) : null}

        {!att ? (
          <Card>
            <Text style={T.p}>Punch in to see today&apos;s outlets, check in and take orders.</Text>
          </Card>
        ) : st.beats.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {st.beats.map((b) => (
              <Chip key={b.id} label={b.id === todayBeat?.id ? `${b.name} · today` : b.name} selected={b.id === beat?.id} onPress={() => setBeatId(b.id)} />
            ))}
          </ScrollView>
        ) : (
          <Card>
            <Text style={T.p}>{st.lastSync ? 'No beat is assigned to you yet. Ask your manager to assign one.' : 'Loading your beats… pull down to refresh.'}</Text>
          </Card>
        )}

        {!att ? null : outlets.length ? (
          <View style={s.list}>
            {outlets.map((o, i) => (
              <OutletRow key={o.id} o={o} v={vmap.get(o.id)} i={i} here={act?.retailer_id === o.id} orderTotal={st.orders.find((x) => x.id === vmap.get(o.id)?.order_id)?.total} last={i === outlets.length - 1} />
            ))}
          </View>
        ) : beat ? (
          <Card>
            <Text style={T.p}>No outlets in {beat.name} yet. Add one from the Add outlet tab.</Text>
          </Card>
        ) : null}

        <View style={{ alignItems: 'center', gap: 6, marginTop: 8 }}>
          <Text style={T.sm}>
            {st.me?.name} · {st.lastSync ? `synced ${time(st.lastSync)}` : 'not synced yet'}
          </Text>
          <Pressable onPress={signOut} hitSlop={12}>
            <Text style={{ color: C.brand, fontWeight: '800' }}>Sign out</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ n, l }: { n: string; l: string }) {
  return (
    <View>
      <Text style={{ color: '#fff', fontSize: 19, fontWeight: '800' }}>{n}</Text>
      <Text style={{ color: '#fff', opacity: 0.9, fontSize: 13 }}>{l}</Text>
    </View>
  );
}

function OutletRow({ o, v, i, here, orderTotal, last }: { o: Retailer; v?: Visit; i: number; here: boolean; orderTotal?: number; last: boolean }) {
  const pill =
    o.status === 'pending' ? <Pill kind="pending" /> : here ? <Pill kind="active" text="Checked in" /> : v ? v.outcome === 'order' ? <Pill kind="delivered" text={`Order ${inr(orderTotal)}`} /> : <Pill kind="noorder" /> : <Pill kind="tovisit" />;
  return (
    <Pressable onPress={() => router.push(`/outlet/${o.id}`)} style={({ pressed }) => [s.row, !last && { borderBottomWidth: 1, borderBottomColor: C.line }, pressed && { backgroundColor: C.bg }]}>
      <View style={[s.dot, v && { backgroundColor: C.okSoft }, o.status === 'pending' && { backgroundColor: C.warnSoft }]}>
        <Text style={{ fontWeight: '800', color: v ? C.ok : C.muted }}>{v ? '✓' : i + 1}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={T.b} numberOfLines={1}>
          {o.name}
        </Text>
        <Text style={T.sm} numberOfLines={1}>
          {[o.outlet_type, o.owner_name, o.area].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {pill}
    </Pressable>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: C.brand, borderRadius: 20, padding: 20 },
  heroSm: { color: '#fff', opacity: 0.9, fontSize: 14, fontWeight: '700' },
  heroH: { color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 2 },
  heroP: { color: '#fff', fontSize: 16, marginTop: 4 },
  bar: { height: 8, backgroundColor: 'rgba(255,255,255,.3)', borderRadius: 9, marginTop: 14, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#fff', borderRadius: 9 },
  list: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 16, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, minHeight: 66 },
  dot: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
});
