import { useState } from 'react';

import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Platform,
} from 'react-native';

import Constants from 'expo-constants';
import type { User } from '@supabase/supabase-js';

import { Page } from '@/life-bank/page';

import {
  signInWithGoogle,
  signOut,
} from '../services/auth';

export default function AuthTestScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(false);

  const supported =
    Platform.OS !== 'web' &&
    Constants.executionEnvironment !== 'storeClient';

  async function handleLogin() {
    setLoading(true);

    try {
      const result = await signInWithGoogle();

      if (result) {
        setUser(result);
      }
    } catch (error) {
      Alert.alert(
        'ログイン失敗',
        error instanceof Error
          ? error.message
          : '認証に失敗しました'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);

    try {
      await signOut();
      setUser(null);
    } catch {
      Alert.alert('ログアウトに失敗しました');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Page title="アカウント" showWithoutData>
      <View style={styles.container}>
        <Text style={styles.title}>ドパ覚醒</Text>
        <Text style={styles.subtitle}>人生の努力を、可視化</Text>
        {!supported ? (
          <Text>GoogleログインにはDevelopment Buildが必要です。</Text>
        ) : user ? (
          <>
            <Text>ログイン成功</Text>
            <Text>{user.email}</Text>
            <TouchableOpacity
              style={styles.button}
              onPress={handleLogout}
              disabled={loading}
            >
              <Text>ログアウト</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            style={styles.button}
            onPress={handleLogin}
            disabled={loading}
          >
            <Text style={styles.buttonText}>
              {loading ? 'ログイン中...' : 'Googleでログイン'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#F5F4ED',
  },

  title: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#59663E',
  },

  subtitle: {
    fontSize: 15,
    color: '#59663E',
    marginTop: 12,
    marginBottom: 40,
  },

  button: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DDDDDD',
    marginTop: 24,
    width: '100%',
    alignItems: 'center',
  },

  buttonText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
