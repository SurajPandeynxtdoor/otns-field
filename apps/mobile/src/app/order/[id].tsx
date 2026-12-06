import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { inr, orderTotals } from '@/lib/format';
import { activeVisit, useApp } from '@/lib/store';
import type { Product } from '@/lib/types';
import { Button, C, ProductImage, T } from '@/lib/ui';

export default function OrderPunch() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const st = useApp();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const outlet = st.retailers.find((r) => r.id === id);
  const visit = activeVisit(st);

  const products = useMemo(() => st.products.filter((p) => p.active && (!q || p.name.toLowerCase().includes(q.toLowerCase()))), [st.products, q]);
  const lines = st.products.filter((p) => (cart[p.id] ?? 0) > 0).map((p) => ({ qty: cart[p.id], ptr: p.ptr, gst_rate: p.gst_rate }));
  const t = orderTotals(lines);
  const units = lines.reduce((s, l) => s + l.qty, 0);
  const add = (pid: string, n: number) => setCart((c) => ({ ...c, [pid]: Math.max(0, (c[pid] ?? 0) + n) }));

  if (!outlet || !visit || visit.retailer_id !== id) {
    return (
      <View style={{ padding: 20, gap: 12 }}>
        <Text style={T.p}>Check in at the outlet before punching an order.</Text>
        <Button title="Back" kind="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const place = () => {
    if (!lines.length) return Alert.alert('Empty order', 'Add at least one product.');
    Alert.alert('Place order?', `${outlet.name}\n${lines.length} products · ${units} units\nTotal ${inr(t.total)} incl. GST`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Place order',
        onPress: () => {
          const o = st.placeOrder(outlet.id, cart, note);
          if (o) router.back();
        },
      },
    ]);
  };

  const row = ({ item: p }: { item: Product }) => (
    <View style={s.line}>
      <ProductImage path={p.image_path} color={p.color} label={p.short_name} />
      <View style={{ flex: 1 }}>
        <Text style={[T.b, { fontSize: 15 }]} numberOfLines={2}>
          {p.name}
        </Text>
        <Text style={T.sm}>
          {p.pack_size} · MRP {inr(p.mrp)} · PTR {inr(p.ptr)}
        </Text>
        <Pressable onPress={() => add(p.id, p.case_size)} hitSlop={6}>
          <Text style={{ color: C.brand, fontWeight: '800', marginTop: 4 }}>+ 1 case ({p.case_size})</Text>
        </Pressable>
      </View>
      <View style={s.step}>
        <Pressable accessibilityLabel={`Fewer ${p.short_name}`} onPress={() => add(p.id, -1)} style={s.stepBtn}>
          <Text style={s.stepTxt}>−</Text>
        </Pressable>
        <TextInput
          accessibilityLabel={`Quantity of ${p.name}`}
          value={cart[p.id] ? String(cart[p.id]) : ''}
          placeholder="0"
          placeholderTextColor={C.muted}
          keyboardType="number-pad"
          onChangeText={(v) => setCart((c) => ({ ...c, [p.id]: Math.max(0, parseInt(v.replace(/\D/g, ''), 10) || 0) }))}
          style={s.qty}
        />
        <Pressable accessibilityLabel={`More ${p.short_name}`} onPress={() => add(p.id, 1)} style={s.stepBtn}>
          <Text style={s.stepTxt}>+</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.panel }} edges={['bottom']}>
      <FlatList
        data={products}
        keyExtractor={(p) => p.id}
        renderItem={row}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}
        ListHeaderComponent={
          <View style={{ paddingVertical: 12, gap: 10 }}>
            <Text style={T.sm}>{outlet.name}</Text>
            <TextInput value={q} onChangeText={setQ} placeholder="Search products" placeholderTextColor={C.muted} style={s.search} />
          </View>
        }
        ListFooterComponent={
          <View style={{ marginTop: 14 }}>
            <Text style={T.label}>Note for distributor</Text>
            <TextInput value={note} onChangeText={setNote} placeholder="Delivery timing, scheme, credit…" placeholderTextColor={C.muted} style={s.search} maxLength={300} />
          </View>
        }
      />
      <View style={s.foot}>
        <View style={s.totRow}>
          <Text style={T.sm}>
            {lines.length} products · {units} units
          </Text>
          <Text style={T.sm}>
            {inr(t.subtotal)} + GST {inr(t.tax)}
          </Text>
        </View>
        <View style={[s.totRow, { marginBottom: 10 }]}>
          <Text style={T.h2}>Total</Text>
          <Text style={T.h2}>{inr(t.total)}</Text>
        </View>
        <Button title="Place order" onPress={place} disabled={!lines.length} />
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  step: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, borderRadius: 12, overflow: 'hidden' },
  stepBtn: { width: 40, height: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  stepTxt: { fontSize: 22, fontWeight: '700', color: C.ink },
  qty: { width: 48, height: 46, textAlign: 'center', fontSize: 16, color: C.ink },
  search: { minHeight: 48, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: C.ink, backgroundColor: C.panel },
  foot: { borderTopWidth: 1, borderTopColor: C.line, padding: 16, backgroundColor: C.panel },
  totRow: { flexDirection: 'row', justifyContent: 'space-between' },
});
