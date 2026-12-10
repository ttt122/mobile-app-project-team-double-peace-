export interface Profile {
  id: 1;
  name: string;
  abilityNote: string;
  dailyMinutes: number;
  createdAt: number;
}

export type GoalCategory =
  | '技術・キャリア'
  | '英語・語学'
  | '健康・運動'
  | '学習・資格'
  | '創作・副業'
  | 'その他';

export type GoalStatus = 'active' | 'done' | 'archived';

export interface Goal {
  id: number;
  title: string;
  category: GoalCategory;
  startDate: string;
  deadline: string;
  status: GoalStatus;
  breakdown: string;
  createdAt: number;
}

export interface Breakdown {
  levels: { level: number; label: string; text: string }[];
  skills: { name: string; order: number; requires: string | null }[];
  abilityNote: string;
  generatedBy: string;
  /** AIが提案し、利用者が承認した達成の証拠と週次の見直し方法。 */
  successCriterion?: string;
  reviewAction?: string;
  /** 旧AI計画の互換形式。現在の新規作成では使わない。 */
  questCopy?: { title: string; detail: string }[];
  /** 分野に依存しないAI計画。報酬・時間・完了方式は固定スロットから導出。 */
  questTemplates?: (Pick<Quest, 'title' | 'detail' | 'skill' | 'minutes' | 'reward' | 'kind' | 'energy' | 'completionType'> & { role: string })[];
}

export type QuestKind = 'normal' | 'micro' | 'start2' | 'health' | 'rest';
export type QuestEnergy = 'low' | 'normal' | 'high' | 'any';
export type EnergyMode = 'low' | 'normal' | 'high' | 'focus' | 'rest';
export type QuestStatus = 'todo' | 'active' | 'done' | 'skipped';

export interface Quest {
  id: number;
  goalId: number | null;
  title: string;
  detail: string;
  skill: string;
  minutes: number;
  reward: number;
  kind: QuestKind;
  completionType: 'instant' | 'duration' | 'distance';
  energy: QuestEnergy;
  targetKm: number | null;
  coachMissionId?: string | null;
  status: QuestStatus;
  questDate: string;
  createdAt: number;
  completedAt: number | null;
}

export interface WalletTransaction {
  id: number;
  refKey: string;
  type: 'deposit' | 'purchase';
  amount: number;
  label: string;
  category: string;
  createdAt: number;
}

export interface LedgerTotals {
  balance: number;
  totalEarned: number;
  totalSpent: number;
}

export interface Purchase {
  id: number;
  itemKey: string;
  name: string;
  price: number;
  createdAt: number;
}

export interface HealthSim {
  id: 1;
  steps: number;
  runKm: number;
  sleepHours: number;
  simDate: string;
  updatedAt: number;
}
