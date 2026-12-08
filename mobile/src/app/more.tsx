import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Keyboard, ScrollView, View } from 'react-native';

import type { Breakdown, Goal } from '@/data/models';
import { useLifeBank } from '@/features/life-bank/state';
import { Action, Card, Copy, Field, SectionTitle, styles } from '@/features/life-bank/ui';
import { emptyDeadline, formatGoalDeadline, GoalDeadline } from '@/life-bank/goal-deadline';
import { Toggle, type ToastMessage } from '@/life-bank/interactions';
import { Reveal } from '@/life-bank/motion';
import { formatYen } from '@/life-bank/overview';
import { Page } from '@/life-bank/page';
import { useLifeBank as useInterface } from '@/life-bank/session';
import { getAuthState } from '@/services/auth';
import type { LifeBankState } from '@/services/life-bank';
import { aiQuestSlots, requestLocalAiPlan, type AiPlanDraft } from '@/services/local-ai';
import { isIndependentAiGoal } from '@/services/plans';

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
      <Copy variant="xs" muted>{breakdown.generatedBy === 'MacのローカルAI' ? 'MacのローカルAIで作成' : '分野別テンプレートから自動生成'}</Copy>
      {breakdown.abilityNote ? <Copy variant="sm" muted>現在の能力　{breakdown.abilityNote}</Copy> : null}
      {breakdown.successCriterion ? <Copy variant="sm">達成の判定基準：{breakdown.successCriterion}</Copy> : null}
      {breakdown.reviewAction ? <Copy variant="sm">週ごとの振り返り：{breakdown.reviewAction}</Copy> : null}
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
  const { demo, setDemo, canUseLocalData, balanceVisible, setBalanceVisible, haptics, setHaptics, reducedMotion, resetScreenState } = useInterface();
  const state = demo ? null : local;
  const router = useRouter();
  const { goalId, section } = useLocalSearchParams<{ goalId?: string; section?: string }>();
  const [title, setTitle] = useState('');
  const [deadlineParts, setDeadlineParts] = useState(emptyDeadline);
  const deadline = formatGoalDeadline(deadlineParts);
  const [aiUrl, setAiUrl] = useState(process.env.EXPO_PUBLIC_LOCAL_AI_URL || 'http://127.0.0.1:8787');
  const [aiToken, setAiToken] = useState('');
  const [aiDraft, setAiDraft] = useState<AiPlanDraft | null>(null);
  const [aiAccount, setAiAccount] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [editAi, setEditAi] = useState(false);
  const aiRequest = useRef(0);
  const [showProfile, setShowProfile] = useState(false);
  const [notice, setNotice] = useState<ToastMessage | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const displayedPlan = state?.goals.find(({ id }) => id === Number(goalId));
  function openPlan(id: number) {
    router.setParams({ goalId: String(id) });
    scroll.current?.scrollTo({ y: 0, animated: !reducedMotion });
  }

  function invalidateAiDraft() {
    aiRequest.current += 1;
    setAiDraft(null);
    setAiAccount(null);
    setAiError('');
  }

  function handleGoalCreated() {
    setTitle('');
    setDeadlineParts(emptyDeadline);
    invalidateAiDraft();
    setEditAi(false);
    Alert.alert('目標を追加しました', undefined, [
      { text: 'さらに追加する', onPress: () => router.setParams({ goalId: undefined, section: 'new-goal' }) },
      { text: '目標一覧に戻る', onPress: () => router.navigate('/skills') },
    ]);
  }

  async function generateAiDraft() {
    if (!state || aiLoading || busy) return;
    const request = ++aiRequest.current;
    const account = getAuthState().user?.id ?? null;
    setAiLoading(true);
    setAiDraft(null);
    setAiError('');
    Keyboard.dismiss();
    try {
      const proposal = await requestLocalAiPlan(aiUrl, aiToken, {
        title: title.trim(), deadline: deadline.trim(),
        abilityNote: state.profile.abilityNote, dailyMinutes: state.profile.dailyMinutes,
      });
      if (request === aiRequest.current && account === (getAuthState().user?.id ?? null)) {
        setAiDraft(proposal);
        setAiAccount(account);
      }
    } catch (error) {
      if (request === aiRequest.current) setAiError(error instanceof Error ? error.message : 'AIの生成に失敗しました。');
    } finally {
      setAiLoading(false);
    }
  }

  function updateAiStage(index: number, value: string) {
    setAiDraft(current => current && ({ ...current,
      stages: current.stages.map((stage, position) => position === index ? value : stage) }));
  }

  function updateAiGuidance(field: 'successCriterion' | 'reviewAction', value: string) {
    setAiDraft(current => current && ({ ...current, [field]: value }));
  }

  function updateAiSkill(index: number, value: string) {
    setAiDraft(current => {
      if (!current) return null;
      const previous = current.skills[index];
      return { ...current,
        skills: current.skills.map((skill, position) => position === index ? value : skill),
        quests: current.quests.map(quest => quest.skill === previous ? { ...quest, skill: value } : quest),
      };
    });
  }

  function updateAiQuest(index: number, field: 'title' | 'detail' | 'skill', value: string) {
    setAiDraft(current => current && ({ ...current,
      quests: current.quests.map((quest, position) => position === index ? { ...quest, [field]: value } : quest) }));
  }

  function confirmDelete(goal: Goal) {
    Alert.alert('目標を削除しますか？', goal.title, [
      { text: 'キャンセル', style: 'cancel' },
      { text: '続ける', onPress: () => Alert.alert('本当に削除しますか？', '紐づくミッションが削除されます。入出金明細は残ります。', [
        { text: 'キャンセル', style: 'cancel' },
        { text: '削除する', style: 'destructive', onPress: () => { void run((api) => api.removeGoal(goal.id)); } },
      ]) },
    ]);
  }

  async function resetData(account: string | null) {
    let completed = false;
    await run(async api => {
      if (account !== (getAuthState().user?.id ?? null)) return;
      await api.resetDemo();
      completed = true;
    });
    if (!completed || account !== (getAuthState().user?.id ?? null)) return;
    resetScreenState();
    Alert.alert('端末内データを消去しました');
  }

  function confirmReset() {
    const account = getAuthState().user?.id ?? null;
    Alert.alert('端末内データをリセットしますか？', '現在の利用者の目標・ミッション・入出金履歴などを消去します。', [
      { text: 'キャンセル', style: 'cancel' },
      { text: '続ける', onPress: () => Alert.alert('データを消去しますか？', '消去したデータは復元できません。', [
        { text: 'キャンセル', style: 'cancel' },
        { text: '消去する', style: 'destructive', onPress: () => {
          if (account === (getAuthState().user?.id ?? null)) void resetData(account);
        } },
      ], { cancelable: true }) },
    ], { cancelable: true });
  }

  return (
    <Page title="設定" scrollRef={scroll} showWithoutData notice={{ message: notice, onDismiss: () => setNotice(null) }}>
      <Card>
        <SectionTitle>アカウント</SectionTitle>
        <Action label="アカウントを管理" tone="outline" onPress={() => router.push('/auth-test')} />
      </Card>
      <Card>
        <SectionTitle>表示と操作</SectionTitle>
        <Toggle value={balanceVisible} label="残高を表示" description="通帳と明細の金額表示を切り替えます。" onChange={setBalanceVisible} />
        {canUseLocalData && <Toggle value={haptics} label="触覚フィードバック" description="対応端末でミッションの達成時に振動します。" onChange={setHaptics} />}
      </Card>
      <Card>
        <SectionTitle>表示中のデータ</SectionTitle>
        {canUseLocalData ? <Toggle value={demo} label="サンプル表示" onChange={setDemo}
          description="操作を試せます。サンプル内の操作は端末内データに反映されません。" />
          : <Copy variant="sm" muted>ブラウザーではサンプルの通帳とミッションを表示しています。</Copy>}
      </Card>
      {!demo && state && <>
        <Card>
          <SectionTitle>端末内データ</SectionTitle>
          <Action label="サンプルデータを保存" tone="outline" disabled={busy}
            onPress={() => { void run(api => api.seedDemo(), ({ created }) => {
              setNotice({ label: created ? 'サンプルデータを保存しました' : '目標があるためサンプルは追加されませんでした' });
            }); }} />
          {state.goals.length > 0 && <Copy variant="sm" muted>目標がある場合、現在のデータが維持されます。</Copy>}
          <Action label="現在のデータをリセット" tone="outline" disabled={busy} onPress={confirmReset} />
        </Card>
        {displayedPlan && (
          <>
            <GoalPlan goal={displayedPlan} />
            <Action label="計画を閉じる" tone="outline" onPress={() => router.setParams({ goalId: undefined })} />
          </>
        )}
        <Reveal key={section ?? 'settings'} style={styles.card} onLayout={({ nativeEvent }) => {
          if (section === 'new-goal' && scroll.current) {
            scroll.current.scrollTo({ y: nativeEvent.layout.y, animated: false });
            router.setParams({ section: undefined });
          }
        }}>
          <SectionTitle>新規目標</SectionTitle>
          <Field label="目標タイトル" placeholder="実現したいことを入力" value={title} onChangeText={value => { setTitle(value); invalidateAiDraft(); }} maxLength={80} />
          <GoalDeadline value={deadlineParts} onChange={value => { setDeadlineParts(value); invalidateAiDraft(); }} />
          <SectionTitle>MacのローカルAIで計画を作成</SectionTitle>
          <Copy variant="sm" muted>目標と期限をもとに、達成の判定基準・道筋・小さな行動・振り返り方をAIが考えます。案を確認・編集してから保存できます。</Copy>
          <Field label="MacのAIサーバーURL" value={aiUrl} onChangeText={setAiUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <Field label="接続コード" value={aiToken} onChangeText={setAiToken} autoCapitalize="none" autoCorrect={false} secureTextEntry />
          <Action label={aiLoading ? 'AIが計画を作成中…' : 'AIで計画案を作る'} tone="outline"
            disabled={busy || aiLoading || !title.trim()} onPress={() => { void generateAiDraft(); }} />
          {!!aiError && <Copy variant="sm" style={{ color: '#a33636' }}>{aiError}</Copy>}
          {aiDraft && aiAccount === (getAuthState().user?.id ?? null) && <>
            <Copy variant="sm" style={styles.bold}>AIの計画案を確認してください</Copy>
            <Copy variant="xs" muted>所要時間・報酬・ミッション種別は既存の規則で決まります。</Copy>
            {editAi ? <Field label="達成の判定基準" value={aiDraft.successCriterion}
                onChangeText={value => updateAiGuidance('successCriterion', value)} maxLength={160} multiline />
              : <Copy variant="sm">達成の判定基準：{aiDraft.successCriterion}</Copy>}
            {editAi ? <Field label="週ごとの振り返り" value={aiDraft.reviewAction}
                onChangeText={value => updateAiGuidance('reviewAction', value)} maxLength={160} multiline />
              : <Copy variant="sm">週ごとの振り返り：{aiDraft.reviewAction}</Copy>}
            {aiDraft.stages.map((stage, index) => editAi
              ? <Field key={index} label={['長期目標', '中期目標', '短期目標', '月間目標', '週間目標'][index]}
                  value={stage} onChangeText={value => updateAiStage(index, value)} maxLength={160} multiline />
              : <Copy key={index} variant="sm">{['長期', '中期', '短期', '月間', '週間'][index]}：{stage}</Copy>)}
            <Copy variant="sm" style={styles.bold}>必要なスキル</Copy>
            {aiDraft.skills.map((skill, index) => editAi
              ? <Field key={index} label={`スキル${index + 1}`} value={skill}
                  onChangeText={value => updateAiSkill(index, value)} maxLength={40} />
              : <Copy key={index} variant="sm">{index + 1}. {skill}</Copy>)}
            <Copy variant="sm" style={styles.bold}>提案されたミッション</Copy>
            {aiDraft.quests.map((quest, index) => editAi
              ? <View key={index} style={{ gap: 8 }}>
                  <Field label={`ミッション${index + 1}の名前`} value={quest.title}
                    onChangeText={value => updateAiQuest(index, 'title', value)} maxLength={80} />
                  <Field label={`ミッション${index + 1}の説明`} value={quest.detail}
                    onChangeText={value => updateAiQuest(index, 'detail', value)} maxLength={200} multiline />
                  <Copy variant="xs" muted>{aiQuestSlots[quest.role].minutes}分 ・ {formatYen(aiQuestSlots[quest.role].reward)}{quest.role === 'focus' ? ' ・ タイマー必須' : ''}</Copy>
                  <View style={styles.row}>{aiDraft.skills.map(skill =>
                    <Action key={skill} label={skill} compact selected={quest.skill === skill}
                      tone={quest.skill === skill ? 'soft' : 'outline'}
                      onPress={() => updateAiQuest(index, 'skill', skill)} />)}</View>
                </View>
              : <Copy key={index} variant="sm">{index + 1}. {quest.title}（{quest.skill}・{aiQuestSlots[quest.role].minutes}分・{formatYen(aiQuestSlots[quest.role].reward)}{quest.role === 'focus' ? '・タイマー' : ''}）{quest.detail}</Copy>)}
            <View style={styles.row}>
              <Action label={editAi ? '編集を終える' : '案を編集'} tone="outline" onPress={() => setEditAi(value => !value)} />
              <Action label="このAI計画で目標を作成" tone="gold" disabled={busy || aiLoading} onPress={() => {
                Keyboard.dismiss();
                if (aiAccount !== (getAuthState().user?.id ?? null)) return;
                void run(api => api.createGoalFromAiPlan({ title, deadline }, aiDraft), handleGoalCreated);
              }} />
              <Action label="案を破棄" tone="outline" onPress={invalidateAiDraft} />
            </View>
          </>}
        </Reveal>

        <Action label={showProfile ? 'プロフィールを閉じる' : 'プロフィール'} tone="outline" onPress={() => setShowProfile(!showProfile)} />
        {showProfile && <ProfileForm profile={state.profile} />}

        <SectionTitle>目標管理</SectionTitle>
        {state.goals.length === 0 && <Card><Copy muted>目標がまだありません。</Copy></Card>}
        {state.goals.map((goal) => (
          <Card key={goal.id}>
            <Copy style={styles.bold}>{goal.title}</Copy>
            <Copy variant="sm" muted>{isIndependentAiGoal(goal) ? 'AI計画' : goal.category} ・ {statusLabel[goal.status]} ・ {goal.progress.done}/{goal.progress.total} 達成 ・ {balanceVisible ? formatYen(goal.progress.earned) : '••••円'}</Copy>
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
