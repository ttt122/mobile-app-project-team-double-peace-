import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useLifeBank } from '@/features/life-bank/state';
import type { LifeBankService, LifeBankState } from '@/services/life-bank';

type Result<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T | null };

export function useServiceQuery<T>(query: (api: LifeBankService) => Promise<T>, enabled = true) {
  const { read, state } = useLifeBank();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ state: LifeBankState; query: typeof query; attempt: number; result: Result<T> }>();

  useFocusEffect(useCallback(() => {
    if (!enabled || !state) return;
    let current = true;
    void read(query).then(
      value => { if (current) setResult({ state, query, attempt, result: { status: 'ready', value } }); },
      () => { if (current) setResult({ state, query, attempt, result: { status: 'error' } }); },
    );
    return () => { current = false; };
  }, [attempt, enabled, query, read, state]));

  const current = enabled && result?.state === state && result?.query === query && result?.attempt === attempt
    ? result.result : { status: 'loading' } as const;
  return { ...current, retry: () => setAttempt(value => value + 1) };
}
