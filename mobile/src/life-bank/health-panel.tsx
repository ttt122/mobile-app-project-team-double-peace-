import { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useLifeBank as useService } from '@/features/life-bank/state';
import { Field } from '@/features/life-bank/ui';
import type { HealthSimInput, HealthSimResult } from '@/services/life-bank';
import { Action, BottomSheet } from './interactions';
import { formatYen } from './overview';
import { useLifeBank } from './session';
import { gap, palette, typography } from './theme';

function readNumber(input: string) {
  const value = input.normalize('NFKC').trim().replace(',', '.');
  return /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

export function HealthPanel({ health, onClose }: { health: HealthSimInput; onClose: () => void }) {
  const { run, busy, error: serviceError } = useService();
  const { notifyCompletion } = useLifeBank();
  const [steps, setSteps] = useState(String(health.steps));
  const [distance, setDistance] = useState(String(health.runKm));
  const [sleep, setSleep] = useState(String(health.sleepHours));
  const [target, setTarget] = useState('');
  const [result, setResult] = useState<HealthSimResult['deposits']>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  function save() {
    const input = { steps: readNumber(steps), runKm: readNumber(distance), sleepHours: readNumber(sleep) };
    setNotice('');
    setResult([]);
    if (!Number.isInteger(input.steps) || input.steps < 0 || input.steps > 200000 ||
      !Number.isFinite(input.runKm) || input.runKm < 0 || input.runKm > 200 ||
      !Number.isFinite(input.sleepHours) || input.sleepHours < 0 || input.sleepHours > 24) {
      setError('歩数は0〜200,000の整数、走行距離は0〜200 km、睡眠は0〜24時間で入力してください。');
      return;
    }
    setError('');
    Keyboard.dismiss();
    void run(api => api.simulateHealth(input), ({ health: saved, deposits }) => {
      setSteps(String(saved.steps));
      setDistance(String(saved.runKm));
      setSleep(String(saved.sleepHours));
      setResult(deposits);
      setNotice(deposits.length ? '距離ミッションを達成しました。' : '今日の記録を保存しました。');
      if (deposits.length) notifyCompletion();
    });
  }

  function create() {
    const km = readNumber(target);
    setNotice('');
    setResult([]);
    if (!Number.isFinite(km) || km < 0.1 || km > 50) {
      setError('目標距離を0.1〜50 kmで入力してください。');
      return;
    }
    setError('');
    Keyboard.dismiss();
    void run(api => api.createHealthQuest(km), () => {
      setTarget('');
      setNotice('距離ミッションを追加しました。走行距離を保存すると達成を判定します。');
    });
  }

  return (
    <BottomSheet title="疑似ヘルスケア" onClose={onClose}>
      <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={typography.muted}>手入力の疑似データです。走行距離が目標に届くと、当日の距離ミッションを達成します。</Text>
        <Text style={typography.section}>距離ミッションの作成</Text>
        <Field label="目標距離（km）" value={target} onChangeText={setTarget} keyboardType="decimal-pad" />
        <Action label="距離ミッションを追加する" disabled={busy} onPress={create} />
        <Text style={typography.section}>今日の記録</Text>
        <Field label="歩数" value={steps} onChangeText={setSteps} keyboardType="number-pad" />
        <Field label="走行距離（km）" value={distance} onChangeText={setDistance} keyboardType="decimal-pad" />
        <Field label="睡眠時間（時間）" value={sleep} onChangeText={setSleep} keyboardType="decimal-pad" />
        <Action label="記録を保存する" kind="primary" disabled={busy} onPress={save} />
        {(error || serviceError) && <Text accessibilityRole="alert" style={styles.error}>{error || serviceError}</Text>}
        {!!notice && <View accessibilityLiveRegion="polite" style={styles.content}>
          <Text style={typography.strong}>{notice}</Text>
          {result.map(deposit => <Text key={deposit.questId} style={typography.body}>{deposit.title}　+{formatYen(deposit.amount)}</Text>)}
        </View>}
      </ScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  content: { gap: gap(3), paddingBottom: gap(1) },
  error: { ...typography.body, color: palette.danger },
});
