import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, PermissionsAndroid, Platform, Vibration } from 'react-native';

import type { StoreItem } from '@/constants/store-items';
import type { Purchase } from '@/data/models';
import { useLifeBank as useLifeBankProvider } from '@/features/life-bank/state';
import { buyDemoItem, completeDemoQuest, makeDemo, type Overview } from './overview';

type Session = {
  demo: boolean;
  canUseLocalData: boolean;
  overview: Overview | null;
  error: string | null;
  refreshing: boolean;
  refresh: () => Promise<void>;
  setDemo: (value: boolean) => void;
  balanceVisible: boolean;
  setBalanceVisible: (value: boolean) => void;
  haptics: boolean;
  setHaptics: (value: boolean) => void;
  reducedMotion: boolean;
  complete: (id: number, onSuccess: (amount: number) => void) => Promise<void>;
  samplePurchases: Purchase[];
  purchaseSample: (item: StoreItem) => boolean;
};

const SessionContext = createContext<Session | null>(null);

function useReducedMotion() {
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    if (Platform.OS === 'web') {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => setReduced(query.matches);
      update();
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }

    let active = true;
    let receivedChange = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      receivedChange = true;
      setReduced(value);
    });
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && !receivedChange) setReduced(value);
    }).catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduced;
}

export function LifeBankSession({ children }: PropsWithChildren) {
  const source = useLifeBankProvider();
  const canUseLocalData = Platform.OS !== 'web';
  const [demo, setDemo] = useState(!canUseLocalData);
  const [sample, setSample] = useState(makeDemo);
  const sampleRef = useRef(sample);
  const [refreshing, setRefreshing] = useState(false);
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [haptics, setHaptics] = useState(true);
  const reducedMotion = useReducedMotion();
  const local = source.state;
  const overview = demo ? sample : local && {
    date: local.date,
    goals: local.goals,
    quests: local.quests,
    totals: local.wallet,
    transactions: local.history,
    earnedToday: local.todayIncome,
  };

  async function refresh() {
    if (demo || source.busy || refreshing) return;
    setRefreshing(true);
    try {
      await source.reload();
    } finally {
      setRefreshing(false);
    }
  }

  async function complete(id: number, onSuccess: (amount: number) => void) {
    function showConfirmation(amount: number) {
      if (haptics) confirmHaptically();
      onSuccess(amount);
    }

    if (!demo) {
      await source.run(api => api.completeQuest(id), deposit => {
        if (deposit) showConfirmation(deposit.amount);
      });
      return;
    }

    const next = completeDemoQuest(sampleRef.current, id);
    if (next === sampleRef.current) return;
    sampleRef.current = next;
    setSample(next);
    showConfirmation(next.transactions[0].amount);
  }

  function purchaseSample(item: StoreItem) {
    if (!demo) return false;
    const next = buyDemoItem(sampleRef.current, item);
    if (next === sampleRef.current) return false;
    sampleRef.current = next;
    setSample(next);
    return true;
  }

  return (
    <SessionContext.Provider value={{
      demo, canUseLocalData, overview, error: demo ? null : source.error, refreshing, refresh, setDemo,
      balanceVisible, setBalanceVisible, haptics, setHaptics, reducedMotion, complete,
      samplePurchases: sample.purchases, purchaseSample,
    }}>
      {children}
    </SessionContext.Provider>
  );
}

function confirmHaptically() {
  if (Platform.OS === 'ios') Vibration.vibrate();
  if (Platform.OS === 'android') {
    const permission = 'android.permission.VIBRATE' as Parameters<typeof PermissionsAndroid.check>[0];
    void PermissionsAndroid.check(permission).then(allowed => {
      if (allowed) Vibration.vibrate(25);
    }).catch(() => {});
  }
}

export function useLifeBank() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('LifeBankSession is missing');
  return session;
}
