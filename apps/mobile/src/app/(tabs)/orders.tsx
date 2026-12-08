import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';

import { inr, istDate, shortDate, time } from '@/lib/format';
import { useApp } from '@/lib/store';
import { C, Pill, T } from '@/lib/ui';
import { DutyGate } from '@/lib/duty';

function Orders() {
  const st = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const today = st.orders.filter((o) => o.order_date === istDate() && o.status !== 'rejected' && o.status !== 'cancelled').reduce((s, o) => s + o.total, 0);

  return (
    <FlatList
      data={st.orders}
      keyExtractor={(o) => o.id}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      refreshControl={<RefreshControl refreshing={st.syncing} onRefresh={() => void st.sync()} />}
      ListHeaderComponent={<Text style={[T.sm, { marginBottom: 4 }]}>{inr(today)} today · last 30 days shown</Text>}
      ListEmptyComponent={<Text style={T.p}>No orders yet. Check in at an outlet to punch one.</Text>}
      renderItem={({ item: o }) => (
        <Pressable onPress={() => setOpen(open === o.id ? null : o.id)} style={{ backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={T.b} numberOfLines={1}>
                {st.retailers.find((r) => r.id === o.retailer_id)?.name ?? 'Outlet'}
              </Text>
              <Text style={T.sm}>
                {o.order_no ?? 'Not sent yet'} · {shortDate(o.order_date)}, {time(o.placed_at)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Text style={T.b}>{inr(o.total)}</Text>
              <Pill kind={o._local ? 'sending' : o.status} />
            </View>
          </View>
          {open === o.id ? (
            <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8, gap: 4 }}>
              {o.items.map((i) => (
                <View key={i.product_id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[T.p, { flex: 1, fontSize: 14 }]}>{i.product_name}</Text>
                  <Text style={[T.p, { fontSize: 14 }]}>
                    {i.qty} × {inr(i.ptr)}
                  </Text>
                </View>
              ))}
              {o.note ? <Text style={T.sm}>Note: {o.note}</Text> : null}
            </View>
          ) : null}
        </Pressable>
      )}
    />
  );
}

export default function OrdersScreen() {
  return (
    <DutyGate afterPunchOut>
      <Orders />
    </DutyGate>
  );
}
