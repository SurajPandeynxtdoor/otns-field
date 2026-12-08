import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';

import { OUTLET_TYPES } from '@/lib/config';
import { shortDate } from '@/lib/format';
import { currentPosition, ensureLocationPermission } from '@/lib/location';
import { type NewRetailer, useApp } from '@/lib/store';
import { Button, C, Card, Chip, Field, Pill, T } from '@/lib/ui';
import { DutyGate } from '@/lib/duty';

type Form = Omit<NewRetailer, 'lat' | 'lng'>;
const blank = (beat: string): Form => ({ name: '', owner_name: '', phone: '', outlet_type: OUTLET_TYPES[0], beat_id: beat, address: '', pincode: '', gstin: '' });

function AddOutlet() {
  const st = useApp();
  const [f, setF] = useState<Form>(() => blank(st.beats[0]?.id ?? ''));
  const [err, setErr] = useState<Partial<Record<keyof Form, string>>>({});
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Form) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const beatId = st.beats.some((b) => b.id === f.beat_id) ? f.beat_id : st.beats[0]?.id ?? '';
  const mine = st.retailers.filter((r) => r.created_by === st.me?.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 8);

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert('Camera needed', 'Allow camera access in Settings to add a storefront photo.');
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.4, exif: false });
    if (!res.canceled && res.assets[0]) setPhoto(res.assets[0].uri);
  };

  const submit = async () => {
    const e: typeof err = {};
    const phone = f.phone.trim();
    const gst = f.gstin.trim().toUpperCase();
    if (f.name.trim().length < 3) e.name = 'Enter the shop name';
    if (f.owner_name.trim().length < 2) e.owner_name = 'Enter the owner name';
    if (!/^[6-9]\d{9}$/.test(phone)) e.phone = 'Enter a 10-digit mobile number';
    else {
      const dup = st.retailers.find((r) => r.phone === phone);
      if (dup) e.phone = `Already registered as ${dup.name}`;
    }
    if (f.address.trim().length < 5) e.address = 'Enter the shop address';
    if (!/^[1-9]\d{5}$/.test(f.pincode.trim())) e.pincode = 'Enter a 6-digit pincode';
    if (gst && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gst)) e.gstin = 'GSTIN format looks wrong';
    if (!beatId) e.name = e.name ?? 'No beat is assigned to you yet';
    setErr(e);
    if (Object.keys(e).length) return;

    setBusy(true);
    try {
      if (!(await ensureLocationPermission(false))) return;
      const pos = await currentPosition();
      if (!pos) return Alert.alert('No GPS fix', 'Stand at the shop entrance and try again. The outlet location is taken from your phone.');
      const row = st.addRetailer({ ...f, beat_id: beatId, lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) }, photo);
      if (row) {
        setF(blank(beatId));
        setPhoto(null);
        Alert.alert('Sent for approval', `${row.name} will appear in your beat once your manager approves it.`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={T.sm}>Stand at the shop when you submit: the outlet&apos;s location is taken from your phone. Your manager approves it before orders can be punched.</Text>
        <Card>
          <Field label="Shop name *" value={f.name} onChangeText={set('name')} error={err.name} autoCapitalize="words" />
          <Field label="Owner name *" value={f.owner_name} onChangeText={set('owner_name')} error={err.owner_name} autoCapitalize="words" />
          <Field label="Mobile number *" value={f.phone} onChangeText={(t) => set('phone')(t.replace(/\D/g, '').slice(0, 10))} error={err.phone} keyboardType="phone-pad" maxLength={10} />
          <Text style={T.label}>Outlet type *</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {OUTLET_TYPES.map((t) => (
              <Chip key={t} label={t} selected={f.outlet_type === t} onPress={() => set('outlet_type')(t)} />
            ))}
          </View>
          <Text style={T.label}>Beat *</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {st.beats.map((b) => (
              <Chip key={b.id} label={b.name} selected={beatId === b.id} onPress={() => set('beat_id')(b.id)} />
            ))}
          </View>
          <Field label="Shop address *" value={f.address} onChangeText={set('address')} error={err.address} multiline style={{ minHeight: 70, paddingTop: 12 }} />
          <Field label="Pincode *" value={f.pincode} onChangeText={(t) => set('pincode')(t.replace(/\D/g, '').slice(0, 6))} error={err.pincode} keyboardType="number-pad" maxLength={6} />
          <Field label="GSTIN (optional)" value={f.gstin} onChangeText={(t) => set('gstin')(t.toUpperCase())} error={err.gstin} autoCapitalize="characters" maxLength={15} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            {photo ? <Image source={{ uri: photo }} style={{ width: 72, height: 72, borderRadius: 12 }} /> : null}
            <Button title={photo ? 'Retake storefront photo' : 'Add storefront photo'} kind="secondary" onPress={takePhoto} style={{ flex: 1 }} />
          </View>
          <Button title="Submit for approval" busy={busy} onPress={submit} />
        </Card>

        {mine.length ? (
          <View style={{ gap: 8 }}>
            <Text style={T.h2}>Your recent outlets</Text>
            {mine.map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={T.b}>{r.name}</Text>
                  <Text style={T.sm}>
                    {st.beats.find((b) => b.id === r.beat_id)?.name ?? ''} · {shortDate(r.created_at.slice(0, 10))}
                  </Text>
                </View>
                <Pill kind={r._local ? 'sending' : r.status} />
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function AddOutletScreen() {
  return (
    <DutyGate>
      <AddOutlet />
    </DutyGate>
  );
}
