import type { GoalCategory } from '../data/models';
import { getPlan } from './plans.ts';

export type AiPlanDraft = {
  stages: string[];
  quests: { title: string; detail: string }[];
};

export type AiPlanRequest = {
  title: string;
  category: GoalCategory;
  abilityNote: string;
  dailyMinutes: number;
  deadline: string;
};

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

export function validateAiPlan(value: unknown, category: GoalCategory): AiPlanDraft {
  if (!value || typeof value !== 'object') throw new LocalAiError('AIの返答を読み取れませんでした。');
  const draft = value as Partial<AiPlanDraft>;
  const expected = getPlan(category).quests.length;
  if (!Array.isArray(draft.stages) || draft.stages.length !== 5
    || !Array.isArray(draft.quests) || draft.quests.length !== expected) {
    throw new LocalAiError('AIの計画の項目数が正しくありません。作り直してください。');
  }
  return {
    stages: draft.stages.map((stage, index) => boundedText(stage, 160, `計画の段階${index + 1}`)),
    quests: draft.quests.map((quest, index) => ({
      title: boundedText(quest?.title, 80, `ミッション${index + 1}の名前`),
      detail: boundedText(quest?.detail, 200, `ミッション${index + 1}の説明`),
    })),
  };
}

export async function requestLocalAiPlan(endpoint: string, token: string, input: AiPlanRequest): Promise<AiPlanDraft> {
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
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const response = await fetch(new URL('/plan', url).toString(), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Life-Bank-Token': token.trim() }, signal: controller.signal,
      body: JSON.stringify({ ...input, templates: getPlan(input.category).quests.map(({ title, detail, skill, minutes, kind, energy }) =>
        ({ title, detail, skill, minutes, kind, energy })) }),
    });
    const body: unknown = await response.json();
    if (!response.ok) {
      const message = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
        ? body.error : `AIサーバーが応答しませんでした（${response.status}）。`;
      throw new LocalAiError(message);
    }
    return validateAiPlan(body, input.category);
  } catch (error) {
    if (error instanceof LocalAiError) throw error;
    throw new LocalAiError(controller.signal.aborted
      ? 'AIの応答が時間内に返りませんでした。MacのOllamaを確認してください。'
      : 'MacのAIサーバーに接続できません。MacとスマホのWi-Fi、URL、サーバーの起動を確認してください。');
  } finally {
    clearTimeout(timeout);
  }
}
