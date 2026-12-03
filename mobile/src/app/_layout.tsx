import { DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { DatabaseGate } from '@/data/database-gate';
import { LifeBankNavigation } from '@/features/life-bank/navigation';
import { LifeBankProvider } from '@/features/life-bank/state';
import { FocusTimerProvider } from '@/life-bank/focus-timer';
import { LifeBankSession } from '@/life-bank/session';
import { palette } from '@/life-bank/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: palette.background, card: palette.surface, border: palette.line, text: palette.ink, primary: palette.goldInk },
};

export default function RootLayout() {
  useEffect(() => { void SplashScreen.hideAsync().catch(() => {}); }, []);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="dark" />
      <DatabaseGate>
        <LifeBankProvider>
          <LifeBankSession>
            <FocusTimerProvider><LifeBankNavigation /></FocusTimerProvider>
          </LifeBankSession>
        </LifeBankProvider>
      </DatabaseGate>
    </ThemeProvider>
  );
}
