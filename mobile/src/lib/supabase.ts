import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';

function createSupabaseClient() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error('Supabaseの接続情報がありません');
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

let client: ReturnType<typeof createSupabaseClient> | undefined;

export function getSupabase() {
  if (!client) {
    client = createSupabaseClient();
  }

  return client;
}