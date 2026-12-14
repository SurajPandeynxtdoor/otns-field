import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { shortDate } from '@/lib/format';
import { useApp } from '@/lib/store';
import { Progress } from '@/lib/target-ui';
import { addDays, buildTree, type Figures, TIER_SHORT } from '@/lib/targets';
import { C, Card, T } from '@/lib/ui';

/** This week's targets: mine, and for sales managers / regional managers, everyone below me. */
export default function TargetsScreen() {
  const st = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const tree = useMemo(() => (st.targets ? buildTree(st.targets.people, st.targets.rows) : []), [st.targets]);
  const meNode = tree.find((n) => n.person.id === st.me?.id);
  const team = meNode ? tree.filter((n) => n.depth > meNode.depth) : [];

  const skus = (f: Figures) => {
    const lines = st.products.map((p) => ({ p, s: f.bySku.get(p.id) })).filter(({ s }) => s && (s.casesTarget || s.casesAchieved));
    if (!lines.length) return <Text style={T.sm}>No SKU targets this week.</Text>;
    return (
      <View style={{ gap: 10 }}>
        {lines.map(({ p, s }) => (
          <Progress key={p.id} label={`${p.short_name} (cases)`} done={s!.casesAchieved} target={s!.casesTarget} />
        ))}
      </View>
    );
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={st.syncing} onRefresh={() => void st.sync()} />}>
      {!st.targets ? (
        <Card>
          <Text style={T.p}>Targets load when the app syncs. Pull down to try now.</Text>
        </Card>
      ) : (
        <>
          <Text style={T.sm}>
            Week of {shortDate(st.targets.week)} – {shortDate(addDays(st.targets.week, 6))}. Only delivered orders count, by the day you took them.
          </Text>
          <Card style={{ gap: 12 }}>
            <Text style={T.h2}>My target</Text>
            {meNode ? (
              <>
                <Progress label="Sales (₹)" done={meNode.own.valueAchieved} target={meNode.own.effValueTarget || null} money />
                <Progress label="Cases" done={meNode.own.casesAchieved} target={meNode.own.casesTarget || null} />
                {skus(meNode.own)}
              </>
            ) : (
              <Text style={T.sm}>No target set for you this week.</Text>
            )}
          </Card>

          {meNode && team.length ? (
            <>
              <Card style={{ gap: 12 }}>
                <Text style={T.h2}>My team (incl. me)</Text>
                <Progress label="Sales (₹)" done={meNode.all.valueAchieved} target={meNode.all.effValueTarget || null} money />
                <Progress label="Cases" done={meNode.all.casesAchieved} target={meNode.all.casesTarget || null} />
              </Card>
              {team.map((n) => {
                const f = n.below ? n.all : n.own;
                const isOpen = open === n.person.id;
                return (
                  <Pressable key={n.person.id} onPress={() => setOpen(isOpen ? null : n.person.id)}>
                    <Card style={{ gap: 10, marginLeft: (n.depth - meNode.depth - 1) * 14 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                        <Text style={T.b}>
                          {n.person.name} <Text style={[T.sm, { fontWeight: '700' }]}>{TIER_SHORT[n.person.tier] ?? 'Rep'}</Text>
                        </Text>
                        <Text style={{ color: C.brand, fontWeight: '800' }}>{isOpen ? 'Hide SKUs' : 'SKUs'}</Text>
                      </View>
                      {n.below ? <Text style={T.sm}>With {n.below} below him</Text> : null}
                      <Progress label="Sales (₹)" done={f.valueAchieved} target={f.effValueTarget || null} money />
                      <Progress label="Cases" done={f.casesAchieved} target={f.casesTarget || null} />
                      {isOpen ? skus(f) : null}
                    </Card>
                  </Pressable>
                );
              })}
            </>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
