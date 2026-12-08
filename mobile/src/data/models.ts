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
  /** AI が提案した文面のみ。時間・報酬・種別は既存テンプレートが正。 */
  questCopy?: { title: string; detail: string }[];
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
