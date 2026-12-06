import { Image } from 'expo-image';
import { ReactNode } from 'react';
import { productImageUrl } from './config';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';

export const C = {
  bg: '#f7f3f1',
  panel: '#ffffff',
  ink: '#1e1519',
  muted: '#6b5d63',
  line: '#e8dfdc',
  brand: '#c8295f',
  brandSoft: '#fbe3ea',
  ok: '#1f6b4f',
  okSoft: '#e1f2ea',
  warn: '#9a5c00',
  warnSoft: '#fff1d6',
  bad: '#b3261e',
  badSoft: '#fde4e1',
};

export const T = StyleSheet.create({
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, lineHeight: 30 },
  h2: { fontSize: 19, fontWeight: '800', color: C.ink },
  b: { fontSize: 16, fontWeight: '700', color: C.ink },
  p: { fontSize: 15, color: C.ink, lineHeight: 21 },
  sm: { fontSize: 13, color: C.muted, lineHeight: 18 },
  label: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 6 },
});

export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'ok' | 'warn' }) {
  const bg = tone === 'ok' ? C.okSoft : tone === 'warn' ? C.warnSoft : C.panel;
  return <View style={[s.card, { backgroundColor: bg, borderColor: tone ? bg : C.line }, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'light';
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = kind === 'primary' ? C.brand : kind === 'light' ? '#fff' : C.panel;
  const fg = kind === 'primary' ? '#fff' : C.brand;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, borderColor: kind === 'secondary' ? C.line : bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: kind === 'secondary' ? C.ink : fg }]}>{title}</Text>}
    </Pressable>
  );
}

const PILL: Record<string, [string, string, string]> = {
  placed: [C.brandSoft, C.brand, 'New'],
  accepted: [C.okSoft, C.ok, 'Accepted'],
  dispatched: [C.warnSoft, C.warn, 'Dispatched'],
  delivered: [C.okSoft, C.ok, 'Delivered'],
  rejected: [C.badSoft, C.bad, 'Rejected'],
  cancelled: [C.badSoft, C.bad, 'Cancelled'],
  pending: [C.warnSoft, C.warn, 'Awaiting approval'],
  active: [C.okSoft, C.ok, 'Approved'],
  sending: [C.bg, C.muted, 'Sending…'],
  tovisit: [C.brandSoft, C.brand, 'To visit'],
  noorder: [C.bg, C.muted, 'No order'],
};
export function Pill({ kind, text }: { kind: string; text?: string }) {
  const [bg, fg, label] = PILL[kind] ?? [C.bg, C.muted, kind];
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[s.pillText, { color: fg }]} numberOfLines={1}>
        {text ?? label}
      </Text>
    </View>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={T.label}>{label}</Text>
      <TextInput placeholderTextColor={C.muted} {...props} style={[s.input, error ? { borderColor: C.bad } : null, props.style]} />
      {error ? <Text style={s.err}>{error}</Text> : null}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[s.chip, selected && { backgroundColor: C.ink, borderColor: C.ink }]}>
      <Text style={[s.chipText, selected && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

/** Simple drawn pouch in the product's colour, so the catalog works without product photos. */
export function Pouch({ color, label, size = 44 }: { color: string; label: string; size?: number }) {
  const c = /^#[0-9a-f]{6}$/i.test(color) ? color : C.brand;
  return (
    <View style={{ width: size, height: size * 1.2, backgroundColor: c, borderRadius: 6, padding: size * 0.1, justifyContent: 'center' }}>
      <View style={{ backgroundColor: 'rgba(255,255,255,.94)', borderRadius: 4, paddingVertical: 3, alignItems: 'center' }}>
        <Text style={{ fontSize: Math.max(6, size * 0.13), fontWeight: '800', color: c }} numberOfLines={1}>
          ONLY TRUTH
        </Text>
        {size > 60 ? (
          <Text style={{ fontSize: size * 0.11, fontWeight: '700', color: C.ink }} numberOfLines={1}>
            {label}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The product's real photo when one has been uploaded, otherwise the drawn pack. Cached on the phone. */
export function ProductImage({ path, color, label, size = 44 }: { path: string | null | undefined; color: string; label: string; size?: number }) {
  const uri = productImageUrl(path);
  if (!uri) return <Pouch color={color} label={label} size={size} />;
  return (
    <Image
      source={{ uri }}
      style={{ width: size, height: size * 1.2, borderRadius: 6, backgroundColor: '#fff' }}
      contentFit="contain"
      cachePolicy="memory-disk"
      transition={150}
      accessibilityLabel={label}
    />
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16 },
  btn: { minHeight: 50, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnText: { fontSize: 16, fontWeight: '800' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontWeight: '800' },
  input: { minHeight: 50, borderWidth: 1, borderColor: C.line, borderRadius: 12, backgroundColor: C.panel, paddingHorizontal: 14, fontSize: 16, color: C.ink },
  err: { color: C.bad, fontSize: 13, fontWeight: '700', marginTop: 4 },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderRadius: 99, paddingHorizontal: 16, minHeight: 42, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '700', color: C.ink },
});
