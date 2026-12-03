import * as WebBrowser from 'expo-web-browser';
import * as Crypto from 'expo-crypto';

import { getSupabase } from '../lib/supabase';

const redirectTo = 'dabblepeace-lifebank://auth-test';

function preparePKCE() {
  if (!globalThis.crypto) {
    Object.defineProperty(globalThis, 'crypto', {
      value: {},
      configurable: true,
    });
  }

  if (!globalThis.crypto.getRandomValues) {
    Object.defineProperty(globalThis.crypto, 'getRandomValues', {
      value: Crypto.getRandomValues,
      configurable: true,
    });
  }

  if (!globalThis.crypto.subtle?.digest) {
    Object.defineProperty(globalThis.crypto, 'subtle', {
      value: {
        digest: (algorithm: string, data: Uint8Array) => {
          if (algorithm !== 'SHA-256') {
            throw new Error('Unsupported algorithm');
          }

          return Crypto.digest(
            Crypto.CryptoDigestAlgorithm.SHA256,
            new Uint8Array(data)
          );
        },
      },
      configurable: true,
    });
  }
}

export async function signInWithGoogle() {
  preparePKCE();

  const supabase = getSupabase();


  const { data, error } =
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });

  if (error) {
    throw error;
  }

  if (!data.url) {
    throw new Error('認証URLを取得できませんでした');
  }

  const authUrl = new URL(data.url);

  if (
    authUrl.searchParams
      .get('code_challenge_method')
      ?.toLowerCase() !== 's256'
  ) {
    throw new Error('安全なPKCE認証を開始できませんでした');
  }

  const result = await WebBrowser.openAuthSessionAsync(
    data.url,
    redirectTo
  );

  if (result.type !== 'success') {
    return null;
  }

  const callback = new URL(result.url);

  if (
    callback.protocol !== 'dabblepeace-lifebank:' ||
    callback.hostname !== 'auth-test'
  ) {
    throw new Error('認証後の接続先が正しくありません');
  }

  const code = callback.searchParams.get('code');

  if (!code) {
    throw new Error('認証コードを取得できませんでした');
  }

  const response =
    await supabase.auth.exchangeCodeForSession(code);

  if (response.error) {
    throw response.error;
  }

  return response.data.user;
}

export async function signOut() {
  const { error } = await getSupabase().auth.signOut({
    scope: 'local',
  });

  if (error) {
    throw error;
  }
}