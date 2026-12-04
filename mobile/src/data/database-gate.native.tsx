import { useEffect, useState, type PropsWithChildren } from 'react';
import { Button, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { colors, fontSize } from '@/theme/tokens';

import { getLifeBankDatabase } from './database.native';
import { guestScope, userScope } from './scope';
import { restoreAuthState } from '@/services/auth';

export function DatabaseGate({ children }: PropsWithChildren) {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const palette = useColorScheme() === 'dark' ? colors.dark : colors.light;

  useEffect(() => {
    let active = true;
    restoreAuthState().then((auth) => getLifeBankDatabase(
      auth.status === 'authenticated' ? userScope(auth.user.id) : guestScope,
    )).then(
      () => {
        if (active) setStatus('ready');
      },
      (error: unknown) => {
        if (!active) return;
        console.error('Could not initialize the LIFE BANK database', error);
        setStatus('error');
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  if (status === 'ready') return <>{children}</>;

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      {status === 'error' ? (
        <Button
          title="再読み込み"
          onPress={() => {
            setStatus('loading');
            setAttempt((value) => value + 1);
          }}
        />
      ) : (
        <Text style={[fontSize.base, { color: palette.text }]}>LIFE BANK を読み込み中…</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
