// Inspired by Lucian UX/UI Prompt #215 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#215
import { router } from 'expo-router';
import {
  createContext, useCallback, useContext, useEffect, useRef, useState,
  type PropsWithChildren,
} from 'react';
import {
  Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View,
} from 'react-native';
import Animated, {
  cancelAnimation, Easing, Keyframe, useAnimatedStyle, useSharedValue,
  withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useLifeBank as useStore } from '@/features/life-bank/state';
import { goalPeriodLabel, localDate, type GoalPeriod } from '@/services/date';
import { attachCoachSteps, coachQuestionLimit, coachStageStart, createCoachPlan, mergeCoachRoadmap, updateCoachAnswer, validateCoachPlan,
  type CoachAnswer, type CoachContext, type CoachPlan, type CoachQuestion, type CoachRequest,
} from '@/services/coach';
import type { LifeBankState } from '@/services/life-bank';
import { layout } from '@/theme/tokens';

import { askCoach, CoachConnectionContext, CoachConnectionFields, useCoachConnection } from './coach-connection';
import { useCoachScroll } from './coach-timeline';
import { GoalChatPlan } from './goal-chat-plan';
import { GoalPeriodCalendar } from './goal-period-calendar';
import { Icon } from './icons';
import { Action, Press } from './interactions';
import { MotionInput } from './motion';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

const GoalChatContext = createContext<(() => void) | null>(null);
const bubbleEntrance = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 8 }, { scale: 0.96 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: Easing.bezier(0.3, 1.4, 0.5, 1) },
}).duration(350);
const panelEntrance = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 18 }, { scale: 0.97 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: Easing.bezier(0.3, 1.15, 0.4, 1) },
}).duration(450);

export function useGoalChat() {
  const launch = useContext(GoalChatContext);
  if (!launch) throw new Error('GoalChatProvider is missing');
  return launch;
}

export function GoalChatProvider({ children }: PropsWithChildren) {
  const { state } = useStore();
  const { demo } = useLifeBank();
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [url, setUrl] = useState(process.env.EXPO_PUBLIC_LOCAL_AI_URL
    || (Platform.OS === 'android' ? 'http://10.0.2.2:8787' : 'http://127.0.0.1:8787'));
  const [token, setToken] = useState('');
  const launch = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  return (
    <GoalChatContext.Provider value={launch}>
      <CoachConnectionContext.Provider value={{ url, token, setUrl, setToken }}>
        {children}
        {!demo && state && <GoalChat key={session} visible={open} profile={state.profile} onClose={close}
          onCreated={() => {
            close();
            setSession(current => current + 1);
            router.navigate('/skills');
          }} />}
      </CoachConnectionContext.Provider>
    </GoalChatContext.Provider>
  );
}

export function GoalChatLauncher({ label = '目標を追加' }: { label?: string }) {
  const launch = useGoalChat();
  return (
    <Press accessibilityLabel={label} onPress={launch} style={styles.launcher}>
      <View style={styles.addMark} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={21} height={21} viewBox="0 0 24 24">
          <Path d="M12 5v14M5 12h14" fill="none" stroke={palette.ink} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      </View>
      <Text style={typography.strong}>{label}</Text>
    </Press>
  );
}

type Message = { role: 'ai' | 'user'; text: string };
type Phase = 'title' | 'period' | 'connect' | 'answer' | 'correction' | 'review';
const initialMessages: Message[] = [{ role: 'ai', text: 'どんな目標を達成したいですか？ まずは一言で教えてください。' }];
const goalIdeas = ['家計簿アプリを作りたい', '運動を習慣にしたい', '資格の勉強を始めたい'];
const emptyPeriod: GoalPeriod = { startDate: '', deadline: '' };

function GoalChat({ visible, profile, onClose, onCreated }: {
  visible: boolean; profile: LifeBankState['profile']; onClose: () => void; onCreated: () => void;
}) {
  const { run, read, busy, error: serviceError } = useStore();
  const { reducedMotion } = useLifeBank();
  const connection = useCoachConnection();
  const [messages, setMessages] = useState(initialMessages);
  const [phase, setPhase] = useState<Phase>('title');
  const [title, setTitle] = useState('');
  const [period, setPeriod] = useState(emptyPeriod);
  const [periodChosen, setPeriodChosen] = useState(false);
  const [loadedDraft, setLoadedDraft] = useState(false);
  const [value, setValue] = useState('');
  const [question, setQuestion] = useState<CoachQuestion>();
  const [answers, setAnswers] = useState<CoachAnswer[]>([]);
  const [correction, setCorrection] = useState<CoachAnswer>();
  const [plan, setPlan] = useState<CoachPlan>();
  const [pending, setPending] = useState<CoachRequest['op']>();
  const [failed, setFailed] = useState<CoachRequest>();
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const [work, setWork] = useState(false);
  const request = useRef<AbortController | null>(null);
  const saving = useRef(false);
  const hadDraft = useRef(false);
  const scroll = useCoachScroll();
  const target = useRef<'end' | 'plan' | 'settings' | 'calendar' | null>(null);
  const [planY, setPlanY] = useState(0);
  const { ref, viewport, height } = scroll;

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!visible || loadedDraft) return;
    let mounted = true;
    void read(api => api.getCoachDraft()).then(draft => {
      if (!mounted || !draft) return;
      const { context } = draft;
      setTitle(context.title);
      setPeriod({ startDate: context.start, deadline: context.deadline });
      setPeriodChosen(draft.periodChosen);
      setAnswers(context.answers);
      setMessages(draft.messages);
      setQuestion(draft.question);
      setPlan(draft.plan);
      setPhase(draft.plan ? 'review' : draft.question ? 'answer' : draft.periodChosen ? 'connect' : 'period');
      target.current = draft.plan ? 'plan' : 'end';
      hadDraft.current = true;
    }).catch(() => {
      if (mounted) setError('前の計画案を読み込めませんでした。');
    }).finally(() => {
      if (mounted) setLoadedDraft(true);
    });
    return () => { mounted = false; };
  }, [loadedDraft, read, visible]);

  useEffect(() => {
    if (!loadedDraft || saving.current || (!title && !hadDraft.current)) return;
    hadDraft.current = !!title;
    const draft = title ? { context: { title, start: period.startDate || localDate(new Date()), deadline: period.deadline,
      dailyMinutes: profile.dailyMinutes, abilityNote: profile.abilityNote, answers },
      periodChosen, messages: messages.slice(-40), question, plan } : null;
    let mounted = true;
    void read(api => api.saveCoachDraft(draft)).catch(() => {
      if (mounted) setError('計画案を端末に保存できませんでした。');
    });
    return () => { mounted = false; };
  }, [answers, loadedDraft, messages, period, periodChosen, plan, profile.abilityNote, profile.dailyMinutes, question, read, title]);

  function addMessages(...next: Message[]) {
    target.current = 'end';
    setMessages(current => [...current, ...next]);
  }

  function scrollToBlock(block: typeof target.current, y: number) {
    if (target.current === block) {
      target.current = null;
      ref.current?.scrollTo({ y, animated: !reducedMotion });
    }
  }

  function context(dates = period, current = answers): CoachContext {
    return { title, start: dates.startDate || localDate(new Date()), deadline: dates.deadline,
      dailyMinutes: profile.dailyMinutes, abilityNote: profile.abilityNote, answers: current };
  }

  async function send(next: CoachRequest) {
    if (request.current) return;
    if (!connection.token.trim()) {
      target.current = 'settings';
      setSettingsOpen(true);
      setFailed(next);
      setError('MacのAIサーバーに表示された接続コードを入力してください。');
      return;
    }
    const controller = new AbortController();
    let retry = next;
    request.current = controller;
    Keyboard.dismiss();
    setSettingsOpen(false);
    setError('');
    setFailed(undefined);
    setPending(next.op);
    try {
      const result = await askCoach(connection, next, controller.signal);
      if (controller.signal.aborted) return;
      if (next.op === 'question') {
        if ('ready' in result) {
          request.current = null;
          setPending(undefined);
          await send({ op: 'roadmap', context: next.context });
        } else if ('topic' in result) {
          addMessages({ role: 'ai', text: result.question });
          setQuestion(result);
          setPhase('answer');
        }
      } else if (next.op === 'roadmap' && 'milestones' in result) {
        const roadmap = plan ? mergeCoachRoadmap(plan, next.context, result) : createCoachPlan(next.context, result);
        addMessages({ role: 'ai', text: plan ? '回答を反映し、詳細が未作成の段階を見直しました。' : 'お話を元に、5段階の計画案を作りました。' });
        target.current = 'plan';
        setPlan(roadmap);
        setPhase('review');
        if (!roadmap.milestones[0].steps.length) {
          const first = roadmap.milestones[0];
          retry = { op: 'steps', context: next.context, milestone: first, blockedTitles: [], starter: true,
            startDay: coachStageStart(roadmap, 'week', localDate(new Date())), targetDay: first.date };
          setPending('steps');
          const steps = await askCoach(connection, retry, controller.signal);
          if (!controller.signal.aborted && 'steps' in steps) setPlan(validateCoachPlan(attachCoachSteps(roadmap, 'week', steps.steps, localDate(new Date()))));
        }
      } else if (plan && next.op === 'steps' && 'steps' in result) {
        setPlan(validateCoachPlan(attachCoachSteps(plan, 'week', result.steps, localDate(new Date()))));
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        target.current = plan || retry.op === 'steps' ? 'plan' : 'end';
        setFailed(retry);
        setError(cause instanceof Error ? cause.message : 'AIの応答を確認できませんでした。');
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(undefined);
      }
    }
  }

  function selectPeriod(dates: GoalPeriod) {
    setPeriod(dates);
    setPeriodChosen(true);
    addMessages({ role: 'user', text: goalPeriodLabel(dates) || '期間は未定' });
    setPhase('connect');
    void send({ op: 'question', context: context(dates) });
  }

  function acceptAnswer(answer: string) {
    if (request.current || saving.current || (phase !== 'answer' && phase !== 'correction')) return;
    const item = phase === 'correction' ? correction && { ...correction, choices: [] } : question;
    if (!item) return;
    const next = updateCoachAnswer(answers, item, answer);
    setAnswers(next);
    setValue('');
    setCorrection(undefined);
    addMessages({ role: 'user', text: answer || 'この質問を飛ばす' });
    setShowAnswers(false);
    const op = (phase === 'correction' && plan) || next.length >= coachQuestionLimit ? 'roadmap' : 'question';
    setPhase(plan ? 'review' : 'connect');
    void send({ op, context: context(period, next) });
  }

  function submit(text = value) {
    const input = text.trim();
    if (!input || request.current || saving.current) return;
    if (phase === 'title') {
      setTitle(input);
      Keyboard.dismiss();
      setValue('');
      addMessages({ role: 'user', text: input }, { role: 'ai', text: 'いつまでに達成したいですか？ 期間は未定でも始められます。' });
      setPhase('period');
      target.current = 'calendar';
    } else acceptAnswer(input);
  }

  function cancel() {
    request.current?.abort();
    request.current = null;
    setPending(undefined);
    if (plan) setPhase('review');
    else if (question) setPhase('answer');
  }

  function close() {
    cancel();
    Keyboard.dismiss();
    onClose();
  }

  function reset() {
    if (pending || busy) return;
    setMessages(initialMessages);
    setPhase('title');
    setTitle('');
    setPeriod(emptyPeriod);
    setPeriodChosen(false);
    setValue('');
    setQuestion(undefined);
    setAnswers([]);
    setCorrection(undefined);
    setPlan(undefined);
    setFailed(undefined);
    setError('');
    setSettingsOpen(false);
    setShowAnswers(false);
    setWork(false);
  }

  async function save() {
    if (!plan || pending || busy || saving.current) return;
    saving.current = true;
    Keyboard.dismiss();
    try { await run(api => api.createCoachGoal(title, plan), onCreated); }
    finally { saving.current = false; }
  }

  const canType = loadedDraft && !pending && !failed && (phase === 'title' || phase === 'answer' || phase === 'correction');
  const placeholders = phase === 'title' ? '例：自分で家計簿アプリを作る' : '自分の言葉で回答する';
  const options = !loadedDraft ? [] : phase === 'title' ? goalIdeas : phase === 'answer' && !pending && !failed ? question?.choices ?? [] : [];

  return (
    <Modal visible={visible} transparent animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modal}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} importantForAccessibility="no" />
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} pointerEvents="box-none" style={styles.safe}>
          <Animated.View entering={reducedMotion ? undefined : panelEntrance} accessibilityViewIsModal
            onAccessibilityEscape={close} style={styles.panel}>
            <View style={styles.header}>
              <View style={styles.aiMark}><Icon name="star" color={palette.goldInk} size={19} /></View>
              <View style={styles.headerCopy}>
                <Text accessibilityRole="header" style={typography.strong}>AIと目標をつくる</Text>
                <Text style={typography.small}>DO PANK ／ ローカルAI</Text>
              </View>
              <Press accessibilityLabel="最初から" disabled={!loadedDraft || !!pending || busy || work} onPress={reset} style={styles.headerButton}>
                <Icon name="refresh" color={palette.ink} size={18} />
              </Press>
              <Press accessibilityLabel="チャットを閉じる" onPress={close} style={styles.headerButton}>
                <Icon name="close" color={palette.ink} size={20} />
              </Press>
            </View>
            <Animated.ScrollView ref={ref} style={styles.transcript} contentContainerStyle={styles.messages}
              keyboardShouldPersistTaps="handled" onScroll={scroll.onScroll} scrollEventThrottle={16}
              onLayout={({ nativeEvent }) => viewport.set(nativeEvent.layout.height)}
              onContentSizeChange={(_width, h) => {
                height.set(h);
                if (target.current === 'end') {
                  target.current = null;
                  ref.current?.scrollToEnd({ animated: !reducedMotion });
                }
              }}>
              {messages.map(({ role, text }, index) => (
                <Animated.View key={index} entering={reducedMotion ? undefined : bubbleEntrance}
                  style={[styles.bubble, role === 'user' && styles.userBubble]}>
                  <Text accessibilityLabel={`${role === 'ai' ? 'AI' : 'あなた'}：${text}`} style={typography.body}>{text}</Text>
                </Animated.View>
              ))}
              {phase === 'period' && <View onLayout={({ nativeEvent }) => scrollToBlock('calendar', nativeEvent.layout.y)}>
                <GoalPeriodCalendar onApply={selectPeriod} onSkip={() => selectPeriod(emptyPeriod)} />
              </View>}
              {settingsOpen && <View style={styles.connection}
                onLayout={({ nativeEvent }) => scrollToBlock('settings', nativeEvent.layout.y)}>
                <CoachConnectionFields disabled={!!pending || work}
                  onConnect={failed ? () => { void send(failed); } : undefined} />
              </View>}
              {!!pending && <View style={[styles.bubble, styles.typing]} accessibilityLiveRegion="polite">
                <View style={styles.dots} aria-hidden><TypingDot delay={0} /><TypingDot delay={150} /><TypingDot delay={300} /></View>
                <Text style={typography.small}>{pending === 'question' ? '次の質問を考えています'
                  : pending === 'steps' ? '週間目標の詳細を作成しています' : '計画案を作成しています'}</Text>
              </View>}
              {!!pending && <Action label="AIの生成を中止" kind="text" onPress={cancel} />}
              {!!error && <Text accessibilityRole="alert" style={[typography.small, styles.error]}>{error}</Text>}
              {!!failed && !pending && <Action label="再試行する" onPress={() => { void send(failed); }} />}
              {!!failed && plan && <Action label="前の計画案を使う" kind="text" onPress={() => { setFailed(undefined); setError(''); }} />}
              {!pending && !work && !plan && phase === 'connect' && !failed && <Action label="AIに相談する"
                onPress={() => { void send({ op: 'question', context: context() }); }} />}
              {!pending && !work && (phase === 'answer' || phase === 'connect') && <Action label="今の内容で計画を作る" kind="text"
                onPress={() => { void send({ op: 'roadmap', context: context() }); }} />}
              {phase === 'answer' && !pending && !failed && <Action label="この質問を飛ばす" kind="text" onPress={() => acceptAnswer('')} />}
              {!plan && !!answers.length && !pending && phase !== 'correction' && <Action label={showAnswers ? '回答一覧を閉じる' : 'インタビューの回答を修正'}
                kind="text" onPress={() => setShowAnswers(current => !current)} />}
              {showAnswers && !pending && phase !== 'correction' && <View style={styles.connection}>
                {answers.map(item => <View key={item.topic}>
                  <Text style={typography.small}>{item.question}</Text>
                  <Action label={item.answer || '未回答'} kind="text" onPress={() => {
                    setCorrection(item); setValue(item.answer); setPhase('correction'); setFailed(undefined); setError('');
                    ref.current?.scrollToEnd({ animated: !reducedMotion });
                  }} />
                </View>)}
              </View>}
              {phase === 'correction' && correction && <>
                <Text style={typography.strong}>{correction.question}</Text>
                <Action label="修正を取り消す" kind="text" onPress={() => {
                  setCorrection(undefined); setValue(''); setPhase(plan ? 'review' : question ? 'answer' : 'connect');
                }} />
              </>}
              {visible && !!plan && phase === 'review' && !showAnswers && <View onLayout={({ nativeEvent }) => {
                setPlanY(nativeEvent.layout.y);
                scrollToBlock('plan', nativeEvent.layout.y);
              }}>
                <GoalChatPlan title={title} plan={plan} onChange={setPlan} onSave={() => { void save(); }} scroll={scroll}
                  parentOffset={planY} disabled={busy} externalPending={!!pending} onWorking={setWork}
                  saveFailed={serviceError}
                  onCorrect={answers.length ? () => { setShowAnswers(true); ref.current?.scrollToEnd({ animated: !reducedMotion }); } : undefined} />
                </View>}
              {!!plan && showAnswers && phase !== 'correction' && <Action label="ロードマップに戻る" kind="text" onPress={() => setShowAnswers(false)} />}
            </Animated.ScrollView>
            {phase !== 'period' && <View style={styles.footer}>
              {options.length > 0 && <View style={styles.replies}>{options.map(reply => (
                <Press key={reply} style={styles.chip} onPress={() => submit(reply)}><Text style={styles.chipText}>{reply}</Text></Press>
              ))}</View>}
              <View style={styles.composer}>
                {canType && <MotionInput testID={`goal-chat-message-${phase}`} accessibilityLabel="チャットのメッセージ"
                  value={value} onChangeText={setValue} placeholder={placeholders} placeholderTextColor={palette.muted}
                  autoCorrect={false} maxLength={phase === 'title' ? 80 : 240} returnKeyType="send" onSubmitEditing={() => submit()}
                  style={[typography.body, styles.input]} />}
                {canType && <Press accessibilityLabel="メッセージを送信" disabled={!value.trim() || busy}
                  style={[styles.send, !value.trim() && styles.sendDisabled]} onPress={() => submit()}>
                  <Icon name="arrow" size={19} color={palette.surface} />
                </Press>}
                {phase !== 'title' && <Press accessibilityLabel="AI接続設定" style={styles.headerButton}
                  disabled={!!pending || work} onPress={() => {
                    if (!settingsOpen) target.current = 'settings';
                    setSettingsOpen(current => !current);
                  }}>
                  <Icon name="settings" color={palette.goldInk} size={19} />
                </Press>}
              </View>
            </View>}
          </Animated.View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function TypingDot({ delay }: { delay: number }) {
  const { reducedMotion } = useLifeBank();
  const lift = useSharedValue(0);
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  useEffect(() => {
    if (!reducedMotion) lift.set(withDelay(delay, withRepeat(withSequence(
      withTiming(-4, { duration: 300 }), withTiming(0, { duration: 700 }),
    ), -1)));
    return () => { cancelAnimation(lift); lift.set(0); };
  }, [delay, lift, reducedMotion]);
  return <Animated.View style={[styles.dot, motion]} />;
}

const styles = StyleSheet.create({
  launcher: { minHeight: 60, padding: gap(2), flexDirection: 'row', alignItems: 'center', gap: gap(3),
    backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.goldLine, borderRadius: corner.panel },
  addMark: { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.gold,
    alignItems: 'center', justifyContent: 'center' },
  modal: { flex: 1, backgroundColor: palette.scrim },
  safe: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: gap(2), paddingBottom: gap(2) },
  panel: { width: '100%', maxWidth: layout.maxWidth, height: '90%', borderRadius: 24, overflow: 'hidden',
    backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  header: { flexDirection: 'row', alignItems: 'center', gap: gap(2), paddingHorizontal: gap(3), paddingVertical: gap(2),
    backgroundColor: palette.surface, borderBottomWidth: 1, borderBottomColor: palette.line },
  aiMark: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: palette.goldSoft },
  headerCopy: { flex: 1 },
  headerButton: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  transcript: { flex: 1 },
  messages: { padding: gap(3), gap: gap(2) },
  bubble: { maxWidth: '86%', paddingHorizontal: gap(3), paddingVertical: gap(2), borderRadius: 15,
    borderBottomLeftRadius: 5, alignSelf: 'flex-start', backgroundColor: palette.surface,
    borderWidth: 1, borderColor: palette.line },
  userBubble: { alignSelf: 'flex-end', backgroundColor: palette.goldSoft, borderColor: palette.goldLine,
    borderBottomLeftRadius: 15, borderBottomRightRadius: 5 },
  connection: { backgroundColor: palette.surface, padding: gap(3), borderRadius: corner.panel, gap: gap(2) },
  typing: { flexDirection: 'row', alignItems: 'center', gap: gap(2) },
  dots: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.goldInk },
  error: { color: palette.danger },
  footer: { borderTopWidth: 1, borderTopColor: palette.line, padding: gap(2), gap: gap(1) },
  replies: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: gap(1), paddingBottom: gap(1) },
  chip: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 22,
    borderWidth: 1, borderColor: palette.goldLine, backgroundColor: palette.surface, paddingHorizontal: gap(3) },
  chipText: { ...typography.small, color: palette.goldInk, fontWeight: '600' },
  composer: { flexDirection: 'row', alignItems: 'center', gap: gap(1) },
  input: { flex: 1, minWidth: 0, minHeight: 44, borderRadius: corner.control, borderWidth: 1, borderColor: palette.line,
    backgroundColor: palette.background, paddingHorizontal: gap(2), fontSize: 16 },
  send: { minWidth: 44, minHeight: 44, borderRadius: corner.control, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.goldInk },
  sendDisabled: { opacity: 0.5 },
});
