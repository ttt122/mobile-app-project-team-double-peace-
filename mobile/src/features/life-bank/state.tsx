import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Alert, AppState } from 'react-native';

import { overlay } from '@/theme/tokens';
import { LifeBankInputError, type LifeBankService, type LifeBankState } from '@/services/life-bank';
import { CoachValidationError } from '@/services/coach';
import { getAuthState, restoreAuthState, subscribeAuthState } from '@/services/auth';
import { guestScope, scopeKey, userScope, type DataScope } from '@/data/scope';
import { openLifeBank } from './service';

type Deposit = { title: string; amount: number };
type RunAction = <Result>(action: (service: LifeBankService) => Promise<Result>, success?: (result: Result) => void) => Promise<void>;

type LifeBankContextValue = {
  state: LifeBankState | null;
  status: 'loading' | 'ready' | 'error' | 'web';
  error: string | null;
  busy: boolean;
  toast: Deposit | null;
  read: <Result>(query: (service: LifeBankService) => Promise<Result>) => Promise<Result | null>;
  run: RunAction;
  reload: () => Promise<void>;
  complete: (questId: number) => void;
};

const LifeBankContext = createContext<LifeBankContextValue | null>(null);

export function LifeBankProvider({ children }: PropsWithChildren) {
  const service = useRef<Promise<LifeBankService | null> | null>(null);
  const activeScope = useRef<DataScope | null>(null);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const [status, setStatus] = useState<LifeBankContextValue['status']>('loading');
  const [state, setState] = useState<LifeBankState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<Deposit | null>(null);
  const [busy, setBusy] = useState(false);

  const read = useCallback(async <Result,>(query: (api: LifeBankService) => Promise<Result>) => {
    const current = generation.current;
    try {
      const api = await service.current;
      if (!api || current !== generation.current) return null;
      const result = await query(api);
      return current === generation.current ? result : null;
    } catch (cause) {
      if (current !== generation.current) return null;
      throw cause;
    }
  }, []);

  const reload = useCallback(async () => {
    if (inFlight.current || !activeScope.current) return;
    const current = generation.current;
    try {
      service.current ??= openLifeBank(activeScope.current);
      const api = await service.current;
      if (current !== generation.current) return;
      if (!api) {
        setStatus('web');
        return;
      }
      const loaded = await api.load();
      if (current !== generation.current) return;
      setState(loaded);
      setError(null);
      setStatus('ready');
    } catch (cause) {
      if (current !== generation.current) return;
      service.current = null;
      setStatus('error');
      setError('データを読み込めませんでした。再読み込みしてください。');
      console.warn('LIFE BANK could not load', cause);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAuthState((auth) => {
      if (!active) return;
      if (auth.status === 'loading') return;
      const nextScope = auth.status === 'authenticated' ? userScope(auth.user.id) : guestScope;
      if (activeScope.current && scopeKey(activeScope.current) === scopeKey(nextScope)) return;
      generation.current += 1;
      const previous = service.current;
      if (previous) void previous.then((api) => api?.dispose()).catch(() => {});
      activeScope.current = nextScope;
      service.current = null;
      inFlight.current = false;
      setState(null);
      setToast(null);
      setError(null);
      setBusy(false);
      setStatus('loading');
      void reload();
    });
    if (getAuthState().status === 'loading') void restoreAuthState();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void reload();
    });
    return () => {
      active = false;
      unsubscribe();
      subscription.remove();
      generation.current += 1;
      const previous = service.current;
      if (previous) void previous.then((api) => api?.dispose()).catch(() => {});
      service.current = null;
      activeScope.current = null;
    };
  }, [reload]);

  const run: RunAction = async (action, success) => {
    if (inFlight.current || !activeScope.current) return;
    const current = generation.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const api = await service.current;
      if (!api || current !== generation.current) return;
      const result = await action(api);
      if (current !== generation.current) return;
      success?.(result);
      const loaded = await api.load();
      if (current !== generation.current) return;
      setState(loaded);
      setStatus('ready');
    } catch (cause) {
      if (current !== generation.current) return;
      if (cause instanceof LifeBankInputError || cause instanceof CoachValidationError) {
        Alert.alert('入力を確認してください', cause.message);
      } else {
        console.warn('LIFE BANK action failed', cause);
        setError('処理を確認できませんでした。再読み込みしてください。');
      }
    } finally {
      if (current === generation.current) {
        setBusy(false);
        inFlight.current = false;
      }
    }
  };

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), overlay.depositToastAutoDismissMs);
    return () => clearTimeout(timeout);
  }, [toast]);

  return (
    <LifeBankContext.Provider value={{
      state, status, error, busy, toast, read, run, reload,
      complete: (id) => { void run((api) => api.completeQuest(id), (deposit) => { if (deposit) setToast(deposit); }); },
    }}>
      {children}
    </LifeBankContext.Provider>
  );
}

export function useLifeBank() {
  const value = useContext(LifeBankContext);
  if (!value) throw new Error('LifeBankProvider is required');
  return value;
}
