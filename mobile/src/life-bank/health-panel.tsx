import { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useLifeBank as useService } from '@/features/life-bank/state';
import { Field } from '@/features/life-bank/ui';
import type { HealthSimInput, HealthSimResult } from '@/services/life-bank';
import { Action, BottomSheet } from './interactions';
import { NextMissionCard } from './next-mission';
import { formatYen } from './overview';
import { useLifeBank } from './session';
import { gap, palette, typography } from './theme';

function readNumber(input: string) {
  const value = input.normalize('NFKC').trim().replace(',', '.');
  return /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

export function HealthPanel({ health, onClose, onNext }: { health: HealthSimInput; onClose: () => void; onNext: (questId?: number) => void }) {
  const { run, busy, error: serviceError } = useService();
  const { notifyCompletion, overview } = useLifeBank();
  const [distance, setDistance] = useState(String(health.runKm));
  const [result, setResult] = useState<HealthSimResult['deposits']>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  function save() {
    const input = { steps: health.steps, runKm: readNumber(distance), sleepHours: health.sleepHours };
    setNotice('');
    setResult([]);
    if (!Number.isFinite(input.runKm) || input.runKm < 0 || input.runKm > 200) {
      setError('走行距離を0〜200 kmで入力してください。');
      return;
    }
    setError('');
    Keyboard.dismiss();
    void run(api => api.simulateHealth(input), ({ health: saved, deposits }) => {
      setDistance(String(saved.runKm));
      setResult(deposits);
      setNotice(deposits.length ? '距離ミッションを達成しました。' : '今日の記録を保存しました。');
      if (deposits.length) notifyCompletion();
    });
  }

  return (
    <BottomSheet title="走行距離を記録" onClose={onClose}>
      <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={typography.muted}>手入力の疑似記録です。距離が目標に届くと、今日の距離ミッションを達成します。</Text>
        <Field label="走行距離（km）" value={distance} onChangeText={setDistance} keyboardType="decimal-pad" />
        <Action label="距離を保存して達成を確認" kind="primary" disabled={busy} onPress={save} />
        {(error || serviceError) && <Text accessibilityRole="alert" style={styles.error}>{error || serviceError}</Text>}
        {!!notice && <View accessibilityLiveRegion="polite" style={styles.content}>
          <Text style={typography.strong}>{notice}</Text>
          {result.map(deposit => <Text key={deposit.questId} style={typography.body}>{deposit.title}　+{formatYen(deposit.amount)}</Text>)}
        </View>}
        {result.length > 0 && <NextMissionCard preferredGoalId={overview?.quests.find(quest => quest.id === result[0].questId)?.goalId ?? undefined}
          onOpen={onNext} />}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  content: { gap: gap(3), paddingBottom: gap(1) },
  error: { ...typography.body, color: palette.danger },
});
