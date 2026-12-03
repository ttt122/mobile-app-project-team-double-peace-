import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Keyboard, ScrollView, View } from 'react-native';

import type { Breakdown, Goal, GoalCategory } from '@/data/models';
import { useLifeBank } from '@/features/life-bank/state';
import { Action, Card, Copy, Field, SectionTitle, styles } from '@/features/life-bank/ui';
import { Toggle } from '@/life-bank/interactions';
import { points } from '@/life-bank/overview';
import { Page } from '@/life-bank/page';
import { useLifeBank as useInterface } from '@/life-bank/session';
import type { LifeBankState } from '@/services/life-bank';
import { goalCategories } from '@/services/plans';

const statusLabel = { active: '進行中', done: '達成済み', archived: 'アーカイブ' } as const;

function ProfileForm({ profile }: { profile: LifeBankState['profile'] }) {
  const { run, busy } = useLifeBank();
  const [name, setName] = useState(profile.name);
  const [abilityNote, setAbilityNote] = useState(profile.abilityNote);
  const [dailyMinutes, setDailyMinutes] = useState(String(profile.dailyMinutes));
  return (
    <Card>
      <Field label="名前" value={name} onChangeText={setName} maxLength={40} />
      <Field label="現在の能力" value={abilityNote} onChangeText={setAbilityNote} maxLength={200} multiline />
      <Field label="1日に使える時間（分）" value={dailyMinutes} onChangeText={setDailyMinutes} keyboardType="number-pad" />
      <Action label="プロフィールを保存" tone="dark" disabled={busy} onPress={() => {
        Keyboard.dismiss();
        void run((api) => api.saveProfile({ name, abilityNote, dailyMinutes }));
      }} />
    </Card>
  );
}

function GoalPlan({ goal }: { goal: Goal }) {
  let breakdown: Breakdown;
  try {
    breakdown = JSON.parse(goal.breakdown) as Breakdown;
    if (!Array.isArray(breakdown?.levels) || !Array.isArray(breakdown?.skills)) return null;
  } catch {
    return null;
  }
  return (
    <Card>
      <SectionTitle>目標の10段階分解</SectionTitle>
      <Copy style={styles.bold}>{goal.title}</Copy>
      <Copy variant="xs" muted>分野別テンプレートから自動生成</Copy>
      {breakdown.abilityNote ? <Copy variant="sm" muted>現在の能力　{breakdown.abilityNote}</Copy> : null}
      {breakdown.levels.map(({ level, label, text }) => (
        <View key={level} style={{ paddingVertical: 5, gap: 2 }}>
          <Copy variant="xs" muted>LEVEL {level} ・ {label}</Copy>
          <Copy variant="sm">{text}</Copy>
        </View>
      ))}
      <Copy variant="sm" style={styles.bold}>スキルの順序</Copy>
      {breakdown.skills.map(({ name, order, requires }) => (
        <Copy key={name} variant="sm">{order + 1}. {name}{requires ? `（前提　${requires}）` : ''}</Copy>
      ))}
    </Card>
  );
}

export default function MoreScreen() {
  const { state: local, run, busy } = useLifeBank();
  const { demo, setDemo, canUseLocalData, balanceVisible, setBalanceVisible, haptics, setHaptics, reducedMotion } = useInterface();
  const state = demo ? null : local;
  const router = useRouter();
  const { goalId } = useLocalSearchParams<{ goalId?: string }>();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GoalCategory>('技術・キャリア');
  const [deadline, setDeadline] = useState('');
  const [showProfile, setShowProfile] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const displayedPlan = state?.goals.find(({ id }) => id === Number(goalId));
  function openPlan(id: number) {
    router.setParams({ goalId: String(id) });
    scroll.current?.scrollTo({ y: 0, animated: !reducedMotion });
  }

  function confirmDelete(goal: Goal) {
    Alert.alert('目標を削除しますか？', goal.title, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '続ける', onPress: () => Alert.alert('本当に削除しますか？', '紐づくクエストが削除されます。ポイント明細は残ります。', [
        { text: 'キャンセル', style: 'cancel' },
        { text: '削除する', style: 'destructive', onPress: () => { void run((api) => api.removeGoal(goal.id)); } },
      ]) },
    ]);
  }

  return (
    <Page title="設定" scrollRef={scroll} showWithoutData>
      <Card>
  <SectionTitle>アカウント</SectionTitle>
  <Copy variant="sm" muted>
    Googleアカウントでログインできます。
  </Copy>
  <Action
    label="Googleログインのテスト"
    tone="outline"
    onPress={() => router.push('/auth-test')}
  />
</Card>
      <Card>
        <SectionTitle>表示と操作</SectionTitle>
        <Toggle value={balanceVisible} label="ポイント残高を表示" description="通帳と明細のポイント表示を切り替えます。" onChange={setBalanceVisible} />
        {canUseLocalData && <Toggle value={haptics} label="触覚フィードバック" description="対応端末でクエストの達成時に振動します。" onChange={setHaptics} />}
      </Card>
      <Card>
        <SectionTitle>表示中のデータ</SectionTitle>
        {canUseLocalData ? <Toggle value={demo} label="サンプル表示" onChange={setDemo}
          description="操作を試せます。サンプル内の操作は端末内データに反映されません。" />
          : <Copy variant="sm" muted>ブラウザーではサンプルの通帳とクエストを表示しています。</Copy>}
      </Card>
      {!demo && state && <>
        {displayedPlan && (
          <>
            <GoalPlan goal={displayedPlan} />
            <Action label="計画を閉じる" tone="outline" onPress={() => router.setParams({ goalId: undefined })} />
          </>
        )}
        <Card>
          <SectionTitle>新規目標</SectionTitle>
          <Field label="目標タイトル" placeholder="実現したいことを入力" value={title} onChangeText={setTitle} maxLength={80} />
          <Copy variant="sm" style={styles.bold}>分野</Copy>
          <View style={styles.row}>
            {goalCategories.map((value) => <Action key={value} label={value} compact selected={category === value}
              tone={category === value ? 'soft' : 'outline'} onPress={() => setCategory(value)} />)}
          </View>
          <Field label="期限（任意）" placeholder="YYYY-MM-DD" value={deadline} onChangeText={setDeadline} autoCapitalize="none" maxLength={10} />
          <Action label="目標を作成する" tone="gold" disabled={busy} onPress={() => {
            Keyboard.dismiss();
            void run((api) => api.createGoal({ title, category, deadline }), (id) => {
              setTitle('');
              setDeadline('');
              openPlan(id);
            });
          }} />
        </Card>

        <Action label={showProfile ? 'プロフィールを閉じる' : 'プロフィール'} tone="outline" onPress={() => setShowProfile(!showProfile)} />
        {showProfile && <ProfileForm profile={state.profile} />}

        <SectionTitle>目標管理</SectionTitle>
        {state.goals.length === 0 && <Card><Copy muted>目標がまだありません。</Copy></Card>}
        {state.goals.map((goal) => (
          <Card key={goal.id}>
            <Copy style={styles.bold}>{goal.title}</Copy>
            <Copy variant="sm" muted>{goal.category} ・ {statusLabel[goal.status]} ・ {goal.progress.done}/{goal.progress.total} 達成 ・ {balanceVisible ? points.format(goal.progress.earned) : '••••'} pt</Copy>
            <View style={styles.row}>
              <Action label="計画を見る" compact onPress={() => openPlan(goal.id)} />
              {goal.status === 'active'
                ? <Action label="達成にする" compact tone="outline" disabled={busy} onPress={() => { void run((api) => api.setGoalStatus(goal.id, 'done')); }} />
                : <Action label="進行中に戻す" compact tone="outline" disabled={busy} onPress={() => { void run((api) => api.setGoalStatus(goal.id, 'active')); }} />}
              {goal.status !== 'archived' && <Action label="アーカイブ" compact tone="outline" disabled={busy} onPress={() => { void run((api) => api.setGoalStatus(goal.id, 'archived')); }} />}
              <Action label="削除" compact tone="outline" disabled={busy} onPress={() => confirmDelete(goal)} />
            </View>
          </Card>
        ))}
      </>}
    </Page>
  );
}
