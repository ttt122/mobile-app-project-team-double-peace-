// Inspired by Lucian UX/UI Prompt #215 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#215
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  createContext, useCallback, useContext, useEffect, useRef, useState,
  type ComponentRef, type PropsWithChildren,
} from 'react';
import {
  Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text,
  useColorScheme, View,
} from 'react-native';
import Animated, {
  cancelAnimation, Easing, Keyframe, useAnimatedStyle, useSharedValue,
  withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useLifeBank as useStore } from '@/features/life-bank/state';
import { Field } from '@/features/life-bank/ui';
import type { LifeBankState } from '@/services/life-bank';
import {
  goalChatHistoryLimit, requestLocalAiPlan, requestLocalAiQuestion,
  type AiPlanDraft, type AiPlanRequest,
} from '@/services/local-ai';
import { colors, layout } from '@/theme/tokens';

import { GoalChatPlan } from './goal-chat-plan';
import { Icon } from './icons';
import { Press } from './interactions';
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
      {children}
      {!demo && state && <GoalChat key={session} visible={open} profile={state.profile}
        url={url} setUrl={setUrl} token={token} setToken={setToken} onClose={close}
        onCreated={() => {
          close();
          setSession(current => current + 1);
          router.navigate('/skills');
        }} />}
    </GoalChatContext.Provider>
  );
}

export function GoalChatLauncher({ label = '目標を追加' }: { label?: string }) {
  const launch = useGoalChat();
  return (
    <Press accessibilityLabel={label} onPress={launch} style={styles.launcher}>
      <View style={styles.glow} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <LinearGradient colors={['#a3f1dc', '#6ec4c6', '#b6a3ed']} start={{ x: 0.08, y: 0 }} end={{ x: 1, y: 1 }} style={styles.aurora}>
          <Svg width={21} height={21} viewBox="0 0 24 24">
            <Path d="M12 5v14M5 12h14" fill="none" stroke="#18343a" strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </LinearGradient>
      </View>
      <Text style={typography.strong}>{label}</Text>
    </Press>
  );
}

type Message = { role: 'ai' | 'user'; text: string };
type Phase = 'title' | 'deadline' | 'connect' | 'answer' | 'review';
type Request = { kind: 'question' | 'plan'; input: AiPlanRequest };
const initialMessages: Message[] = [{ role: 'ai', text: 'どんな目標を達成したいですか？ まずは一言で教えてください。' }];
const goalIdeas = ['家計簿アプリを作りたい', '運動を習慣にしたい', '資格の勉強を始めたい'];
const skipDeadline = '期限は未定';
const skipQuestion = '今の内容で計画を作る';

function readDeadline(value: string) {
  if ([skipDeadline, '未定', 'なし'].includes(value)) return '';
  const parts = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(value.normalize('NFKC'));
  if (!parts) return null;
  const date = `${parts[1]}-${parts[2].padStart(2, '0')}-${parts[3].padStart(2, '0')}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date ? null : date;
}

function GoalChat({ visible, profile, url, setUrl, token, setToken, onClose, onCreated }: {
  visible: boolean; profile: LifeBankState['profile']; url: string; setUrl: (url: string) => void;
  token: string; setToken: (token: string) => void; onClose: () => void; onCreated: () => void;
}) {
  const { run, busy } = useStore();
  const { reducedMotion } = useLifeBank();
  const dark = useColorScheme() === 'dark';
  const [messages, setMessages] = useState(initialMessages);
  const [phase, setPhase] = useState<Phase>('title');
  const [title, setTitle] = useState('');
  const [deadline, setDeadline] = useState('');
  const [value, setValue] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [conversation, setConversation] = useState<string[]>([]);
  const [draft, setDraft] = useState<AiPlanDraft | null>(null);
  const [draftVersion, setDraftVersion] = useState(0);
  const [pending, setPending] = useState<Request['kind'] | null>(null);
  const [failed, setFailed] = useState<Request | null>(null);
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const request = useRef<AbortController | null>(null);
  const saving = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const target = useRef<'end' | 'plan' | 'settings' | 'error' | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  function addMessages(...next: Message[]) {
    target.current = 'end';
    setMessages(current => [...current, ...next]);
  }

  function scrollToBlock(block: 'plan' | 'settings' | 'error', y: number) {
    if (target.current === block) {
      target.current = null;
      scroll.current?.scrollTo({ y, animated: !reducedMotion });
    }
  }

  function baseInput(date: string): AiPlanRequest {
    return { title, deadline: date, abilityNote: profile.abilityNote, dailyMinutes: profile.dailyMinutes };
  }

  async function send(next: Request) {
    if (request.current) return;
    if (!token.trim()) {
      target.current = 'settings';
      setSettingsOpen(true);
      setFailed(next);
      setError('MacのAIサーバーに表示された接続コードを入力してください。');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    Keyboard.dismiss();
    setSettingsOpen(false);
    setError('');
    setFailed(null);
    setPending(next.kind);
    try {
      if (next.kind === 'question') {
        const result = await requestLocalAiQuestion(url, token, next.input, controller.signal);
        if (controller.signal.aborted) return;
        addMessages({ role: 'ai', text: result.question });
        setConversation([result.question]);
        setSuggestions(result.suggestions);
        setPhase('answer');
      } else {
        const plan = await requestLocalAiPlan(url, token, next.input, controller.signal);
        if (controller.signal.aborted) return;
        addMessages({ role: 'ai', text: draft ? 'ご希望を反映した計画案です。' : 'お話をもとに、最初の計画案を作りました。' });
        target.current = 'plan';
        setDraft(plan);
        setDraftVersion(current => current + 1);
        setPhase('review');
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        target.current = 'error';
        setFailed(next);
        setError(cause instanceof Error ? cause.message : 'AIの応答を取得できませんでした。');
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setPending(null);
    }
  }

  function submit(text = value) {
    const answer = text.trim();
    if (!answer || request.current || saving.current || phase === 'connect') return;
    setError('');
    if (phase === 'title') {
      setTitle(answer);
      addMessages({ role: 'user', text: answer }, { role: 'ai', text: '期限はありますか？ 未定でも計画を作れます。' });
      setPhase('deadline');
    } else if (phase === 'deadline') {
      const date = readDeadline(answer);
      if (date === null) {
        setError('期限は YYYY-MM-DD の形式で入力するか、「期限は未定」を選んでください。');
        return;
      }
      setDeadline(date);
      addMessages({ role: 'user', text: date || skipDeadline });
      setPhase('connect');
      const next: Request = { kind: 'question', input: baseInput(date) };
      if (token.trim()) void send(next);
      else {
        target.current = 'settings';
        setFailed(next);
        setSettingsOpen(true);
      }
    } else {
      const history = [...conversation, answer].slice(-goalChatHistoryLimit);
      setConversation(history);
      addMessages({ role: 'user', text: answer });
      void send({ kind: 'plan', input: { ...baseInput(deadline), conversation: history, previousPlan: draft ?? undefined } });
    }
    setValue('');
  }

  async function save() {
    if (!draft || pending || busy || saving.current || failed) return;
    saving.current = true;
    Keyboard.dismiss();
    try {
      await run(api => api.createGoalFromAiPlan({ title, deadline }, draft), onCreated);
    } finally {
      saving.current = false;
    }
  }

  function reset() {
    if (pending || busy) return;
    setMessages(initialMessages);
    setPhase('title');
    setTitle('');
    setDeadline('');
    setValue('');
    setDraft(null);
    setConversation([]);
    setSuggestions([]);
    setFailed(null);
    setError('');
    setSettingsOpen(false);
  }

  function close() {
    Keyboard.dismiss();
    onClose();
  }

  const replies = phase === 'title' ? goalIdeas : phase === 'deadline' ? [skipDeadline]
    : phase === 'answer' && !pending && !failed ? [...new Set([...suggestions, skipQuestion])] : [];
  const canType = phase !== 'connect' && !pending;
  const placeholder = phase === 'title' ? '例：自分で家計簿アプリを作る'
    : phase === 'deadline' ? 'YYYY-MM-DD'
      : phase === 'review' ? '計画への変更や希望を書く' : 'AIに回答する';
  const textColor = dark ? colors.dark.text : palette.ink;
  const accent = dark ? colors.dark.gold : palette.goldInk;

  return (
    <Modal visible={visible} transparent animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modal}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} importantForAccessibility="no" />
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} pointerEvents="box-none" style={styles.safe}>
          <Animated.View entering={reducedMotion ? undefined : panelEntrance} accessibilityViewIsModal
            onAccessibilityEscape={close} style={[styles.panel, dark && styles.panelDark]}>
            <LinearGradient colors={['#253c3b', '#42435e', '#615536']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.header}>
              <View style={styles.aiMark}><Icon name="star" color="#d8f9ee" size={19} /></View>
              <View style={styles.headerCopy}>
                <Text accessibilityRole="header" style={styles.heading}>AIと目標をつくる</Text>
                <Text style={styles.headerNote}>LIFE BANK ／ ローカルAI</Text>
              </View>
              <Press accessibilityLabel="最初から" disabled={!!pending || busy} onPress={reset} style={styles.headerButton}>
                <Icon name="refresh" color={palette.surface} size={18} />
              </Press>
              <Press accessibilityLabel="チャットを閉じる" onPress={close} style={styles.headerButton}>
                <Icon name="close" color={palette.surface} size={20} />
              </Press>
            </LinearGradient>
            <ScrollView ref={scroll} style={styles.transcript} contentContainerStyle={styles.messages}
              keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
              onContentSizeChange={() => {
                if (target.current === 'end') {
                  target.current = null;
                  scroll.current?.scrollToEnd({ animated: !reducedMotion });
                }
              }}>
              {messages.map(({ role, text }, index) => (
                <Animated.View key={index} entering={reducedMotion ? undefined : bubbleEntrance}
                  style={[styles.bubble, role === 'user' ? styles.userBubble : dark && styles.aiBubbleDark]}>
                  <Text accessibilityLabel={`${role === 'ai' ? 'AI' : 'あなた'}：${text}`}
                    style={[typography.body, { color: role === 'user' ? palette.surface : textColor }]}>{text}</Text>
                </Animated.View>
              ))}
              {phase === 'connect' && !pending &&
                <Text style={[typography.small, { color: textColor }]}>AIと話すには、MacのローカルAIに接続します。</Text>}
              {settingsOpen && <View style={styles.connection}
                onLayout={({ nativeEvent }) => scrollToBlock('settings', nativeEvent.layout.y)}>
                <Field label="MacのAIサーバーURL" value={url} onChangeText={setUrl}
                  autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!pending} />
                <Field label="接続コード" value={token} onChangeText={setToken}
                  autoCapitalize="none" autoCorrect={false} secureTextEntry editable={!pending} />
              </View>}
              {pending && <View style={[styles.bubble, styles.typing, dark && styles.aiBubbleDark]} accessibilityLiveRegion="polite">
                <View style={styles.dots} aria-hidden><TypingDot delay={0} /><TypingDot delay={150} /><TypingDot delay={300} /></View>
                <Text style={[typography.small, { color: textColor }]}>{pending === 'question' ? '質問を考えています' : '計画を考えています'}</Text>
              </View>}
              {error && <Text accessibilityRole="alert" style={[typography.small, { color: dark ? '#ffb5af' : palette.danger }]}
                onLayout={({ nativeEvent }) => scrollToBlock('error', nativeEvent.layout.y)}>{error}</Text>}
              {failed && !pending && <Press style={styles.chip} onPress={() => { void send(failed); }}>
                <Text style={styles.chipText}>{error ? 'もう一度試す' : 'AIに相談する'}</Text>
              </Press>}
              {failed && draft && <Press style={styles.chip} onPress={() => {
                setFailed(null);
                setError('');
              }}>
                <Text style={styles.chipText}>前の計画案を使う</Text>
              </Press>}
              {draft && !pending && <View key={draftVersion}
                onLayout={({ nativeEvent }) => scrollToBlock('plan', nativeEvent.layout.y)}>
                <GoalChatPlan aiDraft={draft} setAiDraft={setDraft} disabled={!!pending || !!failed || busy}
                  onSave={() => { void save(); }} />
              </View>}
            </ScrollView>
            <View style={[styles.footer, dark && styles.footerDark]}>
              {replies.length > 0 && <View style={styles.replies}>{replies.map(reply => (
                <Press key={reply} style={[styles.chip, dark && styles.chipDark]} onPress={() => submit(reply)}>
                  <Text style={[styles.chipText, { color: accent }]}>{reply}</Text>
                </Press>
              ))}</View>}
              <View style={styles.composer}>
                {canType && <MotionInput testID={`goal-chat-message-${phase}`} accessibilityLabel="チャットのメッセージ"
                  value={value} onChangeText={setValue}
                  placeholder={placeholder} placeholderTextColor={dark ? '#c2c0b6' : palette.muted} autoCorrect={false}
                  maxLength={phase === 'title' ? 80 : 220} returnKeyType="send" onSubmitEditing={() => submit()}
                  style={[typography.body, styles.input, { color: textColor }, dark && styles.inputDark]} />}
                {canType && <Press accessibilityLabel="メッセージを送信" disabled={!value.trim() || busy}
                  style={[styles.send, !value.trim() && styles.sendDisabled]} onPress={() => submit()}>
                  <Icon name="arrow" size={19} color={palette.surface} />
                </Press>}
                {phase !== 'title' && <Press accessibilityLabel="AI接続設定" style={styles.headerButton}
                  disabled={!!pending} onPress={() => {
                    if (!settingsOpen) target.current = 'settings';
                    setSettingsOpen(current => !current);
                  }}>
                  <Icon name="settings" color={accent} size={19} />
                </Press>}
              </View>
            </View>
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
  glow: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#6ec4c6', padding: 3,
    shadowColor: '#699bbd', shadowOpacity: 0.72, shadowRadius: 10, shadowOffset: { width: 0, height: 1 }, elevation: 5 },
  aurora: { flex: 1, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#e1fff6' },
  modal: { flex: 1, backgroundColor: palette.scrim },
  safe: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: gap(2), paddingBottom: gap(2) },
  panel: { width: '100%', maxWidth: layout.maxWidth, height: '90%', borderRadius: 24, overflow: 'hidden',
    backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line },
  panelDark: { backgroundColor: colors.dark.surface, borderColor: colors.dark['olive-2'] },
  header: { flexDirection: 'row', alignItems: 'center', gap: gap(2), paddingHorizontal: gap(3), paddingVertical: gap(2) },
  aiMark: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#ffffff23' },
  headerCopy: { flex: 1 },
  heading: { ...typography.strong, color: palette.surface },
  headerNote: { ...typography.small, color: '#e0eae6' },
  headerButton: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  transcript: { flex: 1 },
  messages: { padding: gap(3), gap: gap(2) },
  bubble: { maxWidth: '86%', paddingHorizontal: gap(3), paddingVertical: gap(2), borderRadius: 15,
    borderBottomLeftRadius: 5, alignSelf: 'flex-start', backgroundColor: palette.background },
  aiBubbleDark: { backgroundColor: colors.dark['olive-3'] },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#3f6260', borderBottomLeftRadius: 15, borderBottomRightRadius: 5 },
  connection: { backgroundColor: palette.surface, padding: gap(3), borderRadius: corner.panel, gap: gap(2) },
  typing: { flexDirection: 'row', alignItems: 'center', gap: gap(2) },
  dots: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.dark.gold },
  footer: { borderTopWidth: 1, borderTopColor: palette.line, padding: gap(2), gap: gap(1) },
  footerDark: { borderTopColor: colors.dark['olive-2'] },
  replies: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: gap(1), paddingBottom: gap(1) },
  chip: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 22,
    borderWidth: 1, borderColor: palette.goldLine, backgroundColor: palette.surface, paddingHorizontal: gap(3) },
  chipDark: { backgroundColor: colors.dark.surface, borderColor: colors.dark['olive-2'] },
  chipText: { ...typography.small, color: palette.goldInk, fontWeight: '600' },
  composer: { flexDirection: 'row', alignItems: 'center', gap: gap(1) },
  input: { flex: 1, minWidth: 0, minHeight: 44, borderRadius: corner.control, borderWidth: 1, borderColor: palette.line,
    backgroundColor: palette.background, paddingHorizontal: gap(2), fontSize: 16 },
  inputDark: { backgroundColor: colors.dark.bg },
  send: { minWidth: 44, minHeight: 44, borderRadius: corner.control, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#3f6260' },
  sendDisabled: { opacity: 0.5 },
});
