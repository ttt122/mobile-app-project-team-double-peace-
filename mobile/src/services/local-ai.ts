import slots from '../constants/ai-quest-slots.json' with { type: 'json' };
import { deriveCompletionType } from '../data/completion.ts';

export const aiQuestRoles = ['start', 'small', 'action', 'focus', 'review', 'plan'] as const;
export type AiQuestRole = typeof aiQuestRoles[number];
export const aiQuestSlots = slots as Record<AiQuestRole, {
  minutes: number; reward: number; kind: 'micro' | 'normal'; energy: 'low' | 'normal' | 'high';
  completionType: 'instant' | 'duration'; description: string;
}>;

export type AiPlanDraft = {
  successCriterion: string;
  reviewAction: string;
  stages: string[];
  skills: string[];
  quests: { role: AiQuestRole; title: string; detail: string; skill: string }[];
};

export type AiPlanRequest = {
  title: string;
  abilityNote: string;
  dailyMinutes: number;
  deadline: string;
  startDate?: string;
  conversation?: string[];
  previousPlan?: AiPlanDraft;
};

export const goalChatMessageLimit = 240;
export const goalChatHistoryLimit = 12;
export type AiGoalQuestion = { question: string; suggestions: string[] };

export class LocalAiError extends Error {}

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local')) return true;
  const octets = host.split('.').map(Number);
  return octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)
    && (octets[0] === 10 || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
      || (octets[0] === 192 && octets[1] === 168));
}

function boundedText(value: unknown, max: number, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new LocalAiError(`${label}が不正です。AIの案を作り直してください。`);
  }
  return value.trim();
}

export function validateAiPlan(value: unknown): AiPlanDraft {
  if (!value || typeof value !== 'object') throw new LocalAiError('AIの返答を読み取れませんでした。');
  const draft = value as Partial<AiPlanDraft>;
  if (!Array.isArray(draft.stages) || draft.stages.length !== 5
    || !Array.isArray(draft.skills) || draft.skills.length < 3 || draft.skills.length > 6
    || !Array.isArray(draft.quests) || draft.quests.length < 4 || draft.quests.length > 8) {
    throw new LocalAiError('AIの計画の項目数が正しくありません。作り直してください。');
  }
  const skills = draft.skills.map((skill, index) => boundedText(skill, 40, `スキル${index + 1}`));
  if (new Set(skills).size !== skills.length) throw new LocalAiError('同じスキルが重複しています。');
  const quests = draft.quests.map((quest, index) => {
    if (!quest || !aiQuestRoles.includes(quest.role)) throw new LocalAiError(`ミッション${index + 1}の種類が不正です。`);
    const skill = boundedText(quest.skill, 40, `ミッション${index + 1}のスキル`);
    if (!skills.includes(skill)) throw new LocalAiError(`ミッション${index + 1}のスキルが計画にありません。`);
    const title = boundedText(quest.title, 80, `ミッション${index + 1}の名前`);
    const detail = boundedText(quest.detail, 200, `ミッション${index + 1}の説明`);
    const timeInTitle = title.match(/([0-9０-９]+)\s*分間/);
    const number = timeInTitle?.[1].replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10));
    if (quest.role === 'focus' ? number !== '30' : !!timeInTitle) {
      throw new LocalAiError(`ミッション${index + 1}の時間表現を確認してください。集中作業は「30分間」と書きます。`);
    }
    if (deriveCompletionType(aiQuestSlots[quest.role].kind, title, detail) !== aiQuestSlots[quest.role].completionType) {
      throw new LocalAiError(`ミッション${index + 1}の時間表現と達成方法が一致しません。`);
    }
    return {
      role: quest.role,
      title,
      detail,
      skill,
    };
  });
  if (aiQuestSlots[quests[0].role].kind !== 'micro' || new Set(quests.map(quest => quest.title)).size !== quests.length) {
    throw new LocalAiError('最初のミッションを小さな行動にし、名前の重複をなくしてください。');
  }
  if (!quests.some(quest => quest.role === 'review')) {
    throw new LocalAiError('週ごとの振り返りに使えるミッションを1件含めてください。');
  }
  return {
    successCriterion: boundedText(draft.successCriterion, 160, '達成の判定基準'),
    reviewAction: boundedText(draft.reviewAction, 160, '週ごとの振り返り'),
    stages: draft.stages.map((stage, index) => boundedText(stage, 160, `計画の段階${index + 1}`)),
    skills, quests,
  };
}

export async function requestLocalAi(endpoint: string, token: string, path: '/plan' | '/goal-question' | '/coach', input: unknown, signal?: AbortSignal) {
  if (!token.trim()) throw new LocalAiError('MacのAIサーバーに表示された接続コードを入力してください。');
  let url: URL;
  try {
    url = new URL(endpoint.trim());
    if (!['http:', 'https:'].includes(url.protocol) || !isLocalHost(url.hostname) || url.username || url.password
      || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) throw new Error('invalid');
  } catch {
    throw new LocalAiError('MacのローカルIPを使い、URLを http://<MacのIP>:8787 の形式で入力してください。');
  }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const response = await fetch(new URL(path, url).toString(), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Life-Bank-Token': token.trim() }, signal: controller.signal,
      body: JSON.stringify(input),
    });
    const body: unknown = await response.json();
    if (!response.ok) {
      if (path !== '/plan' && response.status === 404) {
        throw new LocalAiError('Macで最新版のAIサーバーを起動し直してください。');
      }
      const message = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error : `AIサーバーが応答しませんでした（${response.status}）。`;
      throw new LocalAiError(message);
    }
    return body;
  } catch (error) {
    if (error instanceof LocalAiError) throw error;
    if (signal?.aborted) throw new LocalAiError('AIへのリクエストを中止しました。');
    throw new LocalAiError(controller.signal.aborted
      ? 'AIの応答が時間内に返りませんでした。MacのOllamaを確認してください。'
      : 'MacのAIサーバーに接続できません。MacとスマホのWi-Fi、URL、サーバーの起動を確認してください。');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

export async function requestLocalAiPlan(endpoint: string, token: string, input: AiPlanRequest, signal?: AbortSignal) {
  return validateAiPlan(await requestLocalAi(endpoint, token, '/plan', input, signal));
}

export async function requestLocalAiQuestion(endpoint: string, token: string, input: AiPlanRequest, signal?: AbortSignal): Promise<AiGoalQuestion> {
  const body = await requestLocalAi(endpoint, token, '/goal-question', input, signal);
  if (!body || typeof body !== 'object' || !('question' in body) || !('suggestions' in body)
    || !Array.isArray(body.suggestions) || body.suggestions.length > 3) {
    throw new LocalAiError('AIの質問を読み取れませんでした。');
  }
  return {
    question: boundedText(body.question, goalChatMessageLimit, 'AIの質問'),
    suggestions: [...new Set(body.suggestions.map(suggestion => boundedText(suggestion, 48, '回答候補')))],
  };
}
