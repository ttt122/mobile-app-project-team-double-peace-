import '@/global.css';

import { DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useSyncExternalStore } from 'react';

import { DatabaseGate } from '@/data/database-gate';
import { LifeBankNavigation } from '@/features/life-bank/navigation';
import { LifeBankProvider } from '@/features/life-bank/state';
import { FocusTimerProvider } from '@/life-bank/focus-timer';
import { GoalChatProvider } from '@/life-bank/goal-chat';
import { MissionTimerProvider } from '@/life-bank/mission-timer';
import { LifeBankSession } from '@/life-bank/session';
import { palette } from '@/life-bank/theme';
import { getAuthState, subscribeAuthState } from '@/services/auth';

void SplashScreen.preventAutoHideAsync().catch(() => {});

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: palette.background, card: palette.surface, border: palette.line, text: palette.ink, primary: palette.goldInk },
};

export default function RootLayout() {
  const auth = useSyncExternalStore(subscribeAuthState, getAuthState, getAuthState);
  const scope = auth.status === 'authenticated' ? auth.user.id : auth.status === 'loading' ? 'loading' : 'guest';
  useEffect(() => { void SplashScreen.hideAsync().catch(() => {}); }, []);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="dark" />
      <DatabaseGate>
        <LifeBankProvider>
          <LifeBankSession key={scope}>
            <FocusTimerProvider>
              <MissionTimerProvider>
                <GoalChatProvider><LifeBankNavigation /></GoalChatProvider>
              </MissionTimerProvider>
            </FocusTimerProvider>
          </LifeBankSession>
        </LifeBankProvider>
      </DatabaseGate>
    </ThemeProvider>
  );
}
