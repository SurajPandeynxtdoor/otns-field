import { Text, View } from 'react-native';

import { inr } from './format';
import { pct } from './targets';
import { C, T } from './ui';

/** A labelled progress bar: green from 100%, amber from 60%, red below. */
export function Progress({ label, done, target, money }: { label: string; done: number; target: number | null; money?: boolean }) {
  const p = pct(done, target || null);
  const tone = p == null ? C.line : p >= 100 ? C.ok : p >= 60 ? C.warn : C.bad;
  const fmt = (n: number) => (money ? inr(n) : (Math.round(n * 10) / 10).toLocaleString('en-IN'));
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={T.sm}>{label}</Text>
        <Text style={[T.sm, { color: C.ink, fontWeight: '700' }]}>
          {fmt(done)}
          {target ? ` / ${fmt(target)}` : ''}
          {p != null ? `  ·  ${p}%` : ''}
        </Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line, overflow: 'hidden' }}>
        <View style={{ height: 8, width: `${Math.min(100, p ?? 0)}%`, backgroundColor: tone }} />
      </View>
    </View>
  );
}
