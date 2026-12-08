import { useMemo, useState } from 'react';
import { FlatList, Text, TextInput, View } from 'react-native';

import { inr } from '@/lib/format';
import { useApp } from '@/lib/store';
import { C, Pill, ProductImage, T } from '@/lib/ui';
import { DutyGate } from '@/lib/duty';

function Catalog() {
  const products = useApp((s) => s.products);
  const [q, setQ] = useState('');
  const list = useMemo(() => products.filter((p) => p.active && (!q || `${p.name} ${p.category}`.toLowerCase().includes(q.toLowerCase()))), [products, q]);

  return (
    <FlatList
      data={list}
      keyExtractor={(p) => p.id}
      numColumns={2}
      columnWrapperStyle={{ gap: 12 }}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 2 }}>
          <Text style={T.sm}>Price to retailer (PTR) is before GST. Margin is on MRP after GST.</Text>
          <TextInput value={q} onChangeText={setQ} placeholder="Search makhana, cashew…" placeholderTextColor={C.muted} style={{ minHeight: 48, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, backgroundColor: C.panel, color: C.ink }} />
        </View>
      }
      ListEmptyComponent={<Text style={T.p}>{products.length ? 'No products match.' : 'Catalog loads after your first sync.'}</Text>}
      renderItem={({ item: p }) => {
        const margin = p.mrp ? Math.round((1 - (p.ptr * (1 + p.gst_rate / 100)) / p.mrp) * 100) : 0;
        return (
          <View style={{ flex: 1, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, gap: 6 }}>
            <View style={{ alignItems: 'center' }}>
              <ProductImage path={p.image_path} color={p.color} label={p.short_name} size={80} />
            </View>
            <Text style={[T.b, { fontSize: 14 }]} numberOfLines={2}>
              {p.name}
            </Text>
            <Text style={T.sm}>
              {p.pack_size} · case of {p.case_size}
            </Text>
            <Text style={[T.sm, { color: C.ink }]}>
              MRP <Text style={{ fontWeight: '800' }}>{inr(p.mrp)}</Text> · PTR <Text style={{ fontWeight: '800' }}>{inr(p.ptr)}</Text>
            </Text>
            <Pill kind="active" text={`${margin}% retailer margin`} />
          </View>
        );
      }}
    />
  );
}

export default function CatalogScreen() {
  return (
    <DutyGate>
      <Catalog />
    </DutyGate>
  );
}
