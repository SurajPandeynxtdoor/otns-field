import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { REP_EMAIL_DOMAIN } from '@/lib/config';
import { useApp } from '@/lib/store';
import { supabase, supabaseConfigured } from '@/lib/supabase';
import { Button, C, Card, Field, T } from '@/lib/ui';

export default function Login() {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function signIn() {
    setError('');
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter your 10-digit mobile number');
    if (!/^\d{6}$/.test(pin)) return setError('Enter your 6-digit PIN');
    setBusy(true);
    await useApp.getState().clear();
    const { data, error: e } = await supabase.auth.signInWithPassword({ email: `${phone}@${REP_EMAIL_DOMAIN}`, password: pin });
    if (e) {
      setBusy(false);
      return setError(/invalid/i.test(e.message) ? 'Mobile number or PIN is wrong. Ask your manager to reset your PIN.' : e.message);
    }
    const { data: prof } = await supabase.from('profiles').select('active').eq('id', data.user.id).maybeSingle();
    if (prof && !prof.active) {
      await supabase.auth.signOut();
      setBusy(false);
      return setError('This account has been switched off. Contact your manager.');
    }
    setBusy(false);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.brand }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 20 }} keyboardShouldPersistTaps="handled">
          <View style={{ marginBottom: 24 }}>
            <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800' }}>Only Truth Field</Text>
            <Text style={{ color: '#fff', opacity: 0.9, fontSize: 16, marginTop: 4 }}>Sign in with the mobile number and PIN your manager gave you.</Text>
          </View>
          <Card>
            {!supabaseConfigured ? (
              <Text style={[T.p, { color: C.bad, marginBottom: 12 }]}>App is not configured: EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY are missing. See SETUP.md.</Text>
            ) : null}
            <Field label="Mobile number" value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(0, 10))} keyboardType="phone-pad" autoComplete="tel" maxLength={10} placeholder="98XXXXXXXX" />
            <Field label="PIN" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} placeholder="6 digits" />
            {error ? <Text style={{ color: C.bad, fontWeight: '700', marginBottom: 12 }}>{error}</Text> : null}
            <Button title="Sign in" onPress={signIn} busy={busy} />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
