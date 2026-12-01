import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { DatabaseGate } from '@/data/database-gate';
import { LifeBankNavigation } from '@/features/life-bank/navigation';
import { LifeBankProvider } from '@/features/life-bank/state';
import { useColorScheme } from '@/hooks/use-color-scheme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function TabLayout() {
  const colorScheme = useColorScheme();

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <DatabaseGate>
        <LifeBankProvider>
          <LifeBankNavigation />
        </LifeBankProvider>
      </DatabaseGate>
    </ThemeProvider>
  );
}
