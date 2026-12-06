import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { NO_ORDER_REASONS } from '@/lib/config';
import { inr, shortDate, time } from '@/lib/format';
import { activeVisit, todayAttendance, todayVisits, useApp } from '@/lib/store';
import { Button, C, Card, Chip, Pill, T } from '@/lib/ui';

export default function Outlet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const st = useApp();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState(NO_ORDER_REASONS[0]);
  const [preview, setPreview] = useState<string | null>(null);

  const o = st.retailers.find((r) => r.id === id);
  if (!o) return <Text style={[T.p, { padding: 20 }]}>Outlet not found.</Text>;

  const att = todayAttendance(st);
  const act = activeVisit(st);
  const visit = todayVisits(st).find((v) => v.retailer_id === o.id && v.checkout_at);
  const here = act?.retailer_id === o.id ? act : null;
  const last = st.orders.filter((x) => x.retailer_id === o.id).sort((a, b) => b.placed_at.localeCompare(a.placed_at))[0];
  const beat = st.beats.find((b) => b.id === o.beat_id);

  const checkIn = async () => {
    setBusy(true);
    try {
      const v = await st.checkIn(o.id);
      if (v && o.lat == null) Alert.alert('Location saved', 'This outlet had no saved location, so your check-in has saved it. Future check-ins are measured from here.');
      else if (v?.outside_geofence) Alert.alert('Outside the outlet area', `You are about ${v.distance_m} m from where this outlet was saved. The visit is recorded and flagged for your manager.`);
      if (v?.mocked) Alert.alert('Fake GPS detected', 'Your phone reported a mock location. This visit is flagged for your manager.');
    } finally {
      setBusy(false);
    }
  };
  const takePhoto = async () => {
    if (!here) return;
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Camera needed', 'Allow camera access in Settings to add a shelf photo.');
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.4, allowsEditing: false, exif: false });
    if (res.canceled || !res.assets[0]) return;
    setPreview(res.assets[0].uri);
    await st.attachPhoto(here.id, res.assets[0].uri);
  };

  return (
    <>
      <Stack.Screen options={{ title: o.name }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <Card>
          <Text style={T.h2}>{o.name}</Text>
          <Text style={[T.sm, { marginTop: 2 }]}>
            {[o.owner_name, o.outlet_type, beat?.name, o.outlet_code].filter(Boolean).join(' · ')}
          </Text>
          {o.address || o.pincode || o.area ? (
            <Text style={[T.p, { marginTop: 10 }]}>{[o.address, o.area, o.pincode].filter(Boolean).join(', ')}</Text>
          ) : null}
          {o.phone ? (
            <Pressable onPress={() => Linking.openURL(`tel:${o.phone}`)} hitSlop={8}>
              <Text style={{ color: C.brand, fontWeight: '800', marginTop: 6 }}>Call {o.phone}</Text>
            </Pressable>
          ) : null}
          {o.lat != null && o.lng != null ? (
            <Pressable onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}`)} hitSlop={8}>
              <Text style={{ color: C.brand, fontWeight: '800', marginTop: 6 }}>Directions</Text>
            </Pressable>
          ) : (
            <Text style={[T.sm, { marginTop: 6 }]}>Location not saved yet: your first check-in here will save it.</Text>
          )}
          {o.gstin ? <Text style={[T.sm, { marginTop: 6 }]}>GSTIN {o.gstin}</Text> : null}
          <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {last ? (
              <>
                <Text style={T.sm}>
                  Last order {shortDate(last.order_date)}: <Text style={{ fontWeight: '800', color: C.ink }}>{inr(last.total)}</Text>
                </Text>
                <Pill kind={last._local ? 'sending' : last.status} />
              </>
            ) : (
              <Text style={T.sm}>No orders yet</Text>
            )}
          </View>
        </Card>

        {o.status === 'pending' ? (
          <Card tone="warn">
            <Text style={T.p}>Waiting for manager approval. Orders unlock once this outlet is approved.</Text>
          </Card>
        ) : visit ? (
          <Card tone="ok">
            <Text style={T.b}>
              Visited {time(visit.checkin_at)} – {time(visit.checkout_at)}
            </Text>
            <Text style={T.p}>
              {visit.outcome === 'order' ? `Order placed · ${inr(st.orders.find((x) => x.id === visit.order_id)?.total)}` : `No order: ${visit.no_order_reason}`}
            </Text>
          </Card>
        ) : here ? (
          <>
            <Card tone={here.outside_geofence || here.mocked ? 'warn' : 'ok'}>
              <Text style={T.b}>Checked in {time(here.checkin_at)}</Text>
              <Text style={T.p}>
                {here.distance_m} m from the outlet&apos;s saved location
                {here.outside_geofence ? `, outside the ${st.settings.geofence_m} m limit. Flagged for your manager.` : '.'}
              </Text>
            </Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {preview ? <Image source={{ uri: preview }} style={{ width: 72, height: 72, borderRadius: 12 }} /> : null}
              <Button title={here.photo_path ? 'Retake shelf photo' : 'Add shelf photo'} kind="secondary" onPress={takePhoto} style={{ flex: 1 }} />
            </View>
            <Button title="Punch order" onPress={() => router.push(`/order/${o.id}`)} />
            <Card>
              <Text style={T.label}>No order? Pick a reason</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                {NO_ORDER_REASONS.map((r) => (
                  <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(r)} />
                ))}
              </View>
              <Button title="No order, check out" kind="secondary" onPress={() => st.noOrder(reason)} />
            </Card>
          </>
        ) : act ? (
          <Card tone="warn">
            <Text style={T.p}>You are checked in at {st.retailers.find((r) => r.id === act.retailer_id)?.name ?? 'another outlet'}. Check out there first.</Text>
          </Card>
        ) : !att ? (
          <>
            <Card>
              <Text style={T.p}>Start your day to check in here.</Text>
            </Card>
            <Button title="Start my day" onPress={() => void st.startDay()} />
          </>
        ) : att.ended_at ? (
          <Card>
            <Text style={T.p}>Your day is closed. Visits reopen tomorrow.</Text>
          </Card>
        ) : (
          <>
            <Button title="Check in here" busy={busy} onPress={checkIn} />
            <Text style={[T.sm, { textAlign: 'center' }]}>Records your GPS location and time. Be within {st.settings.geofence_m} m of the outlet.</Text>
          </>
        )}
      </ScrollView>
    </>
  );
}
