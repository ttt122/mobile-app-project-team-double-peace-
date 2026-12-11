import { createContext, useContext } from 'react';
import { View } from 'react-native';

import { Field } from '@/features/life-bank/ui';
import { validateCoachResponse, type CoachRequest } from '@/services/coach';
import { requestLocalAi } from '@/services/local-ai';

import { gap } from './theme';

export type CoachConnection = {
  url: string; setUrl: (value: string) => void;
  token: string; setToken: (value: string) => void;
};

export const CoachConnectionContext = createContext<CoachConnection | null>(null);

export function useCoachConnection() {
  const connection = useContext(CoachConnectionContext);
  if (!connection) throw new Error('CoachConnectionContext is missing');
  return connection;
}

export function CoachConnectionFields({ disabled, onConnect }: { disabled?: boolean; onConnect?: () => void }) {
  const { url, token, setUrl, setToken } = useCoachConnection();
  return <View style={{ gap: gap(2) }}>
    <Field label="MacのAIサーバーURL" value={url} onChangeText={setUrl}
      autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!disabled} />
    <Field label="接続コード" value={token} onChangeText={setToken}
      autoCapitalize="none" autoCorrect={false} secureTextEntry editable={!disabled} returnKeyType="go" onSubmitEditing={onConnect} />
  </View>;
}

export async function askCoach(connection: Pick<CoachConnection, 'url' | 'token'>, request: CoachRequest, signal?: AbortSignal) {
  return validateCoachResponse(request, await requestLocalAi(connection.url, connection.token, '/coach', request, signal));
}
