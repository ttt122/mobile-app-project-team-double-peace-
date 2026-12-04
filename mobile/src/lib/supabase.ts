import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

function createSupabaseClient() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error('Supabaseの接続情報がありません');
  }

  return createClient(url, key, {
    auth: {
      storage: Platform.OS === 'web' ? undefined : secureStorage,
      autoRefreshToken: Platform.OS !== 'web',
      persistSession: Platform.OS !== 'web',
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

let client: ReturnType<typeof createSupabaseClient> | undefined;
let lifecycleRegistered = false;

export function getSupabase() {
  if (!client) {
    client = createSupabaseClient();
  }

  if (Platform.OS !== 'web' && !lifecycleRegistered) {
    lifecycleRegistered = true;
    const auth = client.auth;
    AppState.addEventListener('change', (state) => {
      if (state === 'active') auth.startAutoRefresh();
      else auth.stopAutoRefresh();
    });
    if (AppState.currentState !== 'active') auth.stopAutoRefresh();
  }

  return client;
}
