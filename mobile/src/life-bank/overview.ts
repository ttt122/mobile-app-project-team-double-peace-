import type { StoreItem } from '@/constants/store-items';
import type { LedgerTotals, Purchase, Quest, WalletTransaction } from '@/data/models';
import type { LifeBankState } from '@/services/life-bank';

export type Overview = {
  date: string;
  goals: LifeBankState['goals'];
  quests: Quest[];
  totals: LedgerTotals;
  transactions: WalletTransaction[];
  earnedToday: number;
};

type DemoOverview = Overview & { purchases: Purchase[] };

export const amountNumber = new Intl.NumberFormat('ja-JP');
export const yenUnit = '円';

export function formatYen(amount: number) {
  return `${amountNumber.format(amount)}${yenUnit}`;
}
export const shortDate = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
export const transactionDate = new Intl.DateTimeFormat('ja-JP', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
});

function dayKey(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

const demoQuests = [
  { id: 1, title: 'SQLの問題を1問解く', skill: 'データベース', detail: '参考書の練習問題から、SELECT文を使う問題を1つ解く。', minutes: 15, reward: 150 },
  { id: 2, title: '技術英語を10語覚える', skill: '英語・発信', detail: '単語と例文を声に出して、意味を確認する。', minutes: 10, reward: 100 },
  { id: 3, title: '参考書を1ページ読む', skill: 'プログラミング基礎', detail: '読み終えたら、覚えておきたいことを1行まとめる。', minutes: 5, reward: 30 },
  { id: 4, title: 'コードを1行書く', skill: 'プログラミング基礎', detail: '昨日のコードを開いて、小さな変更を1つ加える。', minutes: 5, reward: 50 },
];

export function makeDemo(): DemoOverview {
  const now = new Date();
  const date = dayKey(now);
  const category = '技術・キャリア';
  const earlier = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 19).getTime();
  const quests: Quest[] = demoQuests.map(quest => ({
    ...quest, goalId: 1, kind: 'normal', completionType: 'instant', energy: 'any', targetKm: null, questDate: date,
    status: quest.id === 4 ? 'done' : 'todo', createdAt: now.getTime(),
    completedAt: quest.id === 4 ? now.getTime() : null,
  }));
  const transactions: WalletTransaction[] = [
    { id: 3, refKey: 'demo:quest:4', type: 'deposit', amount: 50, label: 'コードを1行書く', category, createdAt: now.getTime() },
    { id: 2, refKey: 'demo:purchase:1', type: 'purchase', amount: -800, label: '観葉植物セット', category: '', createdAt: earlier },
    { id: 1, refKey: 'demo:earlier', type: 'deposit', amount: 13230, label: 'これまでの獲得額', category, createdAt: earlier - 86_400_000 },
  ];
  const goals: Overview['goals'] = [{
    id: 1, title: '小さなアプリを公開する', category, deadline: '', status: 'active', createdAt: earlier,
    progress: { total: 4, done: 1, earned: 50, percent: 25 },
    breakdown: JSON.stringify({
      levels: [
        { level: 1, label: '目標', text: '小さなアプリを1本完成させて公開する' },
        { level: 2, label: '今週', text: 'データの保存と読み取りを試す' },
        { level: 3, label: '今日', text: 'SQLの練習問題を1問解く' },
      ],
      skills: [{ name: 'プログラミング基礎' }, { name: 'データベース' }, { name: '英語・発信' }],
    }),
  }];
  return {
    date, goals, quests, transactions, totals: { balance: 12480, totalEarned: 13280, totalSpent: 800 }, earnedToday: 50,
    purchases: [{ id: 1, itemKey: 'plant-set', name: '観葉植物セット', price: 800, createdAt: earlier }],
  };
}

function ledgerTotals(transactions: WalletTransaction[]): LedgerTotals {
  return transactions.reduce<LedgerTotals>((result, item) => ({
    balance: result.balance + item.amount,
    totalEarned: result.totalEarned + Math.max(0, item.amount),
    totalSpent: result.totalSpent + Math.max(0, -item.amount),
  }), { balance: 0, totalEarned: 0, totalSpent: 0 });
}

export function buyDemoItem(demo: DemoOverview, item: StoreItem): DemoOverview {
  if (demo.totals.balance < item.price) return demo;
  const previousPurchase = demo.purchases.at(-1);
  const purchase = { ...item, id: (previousPurchase?.id ?? 0) + 1, createdAt: Date.now() };
  const transactions: WalletTransaction[] = [{
    id: demo.transactions[0].id + 1, refKey: `demo:purchase:${purchase.id}`, type: 'purchase',
    amount: -item.price, label: item.name, category: '', createdAt: purchase.createdAt,
  }, ...demo.transactions];
  return { ...demo, transactions, totals: ledgerTotals(transactions), purchases: [...demo.purchases, purchase] };
}

export function completeDemoQuest(demo: DemoOverview, id: number): DemoOverview {
  const quest = demo.quests.find(item => item.id === id);
  if (!quest || quest.status === 'done' || quest.status === 'skipped') return demo;

  const createdAt = Date.now();
  const transactions: WalletTransaction[] = [{
    id: demo.transactions[0].id + 1, refKey: `demo:quest:${id}`, type: 'deposit',
    amount: quest.reward, label: quest.title, category: demo.goals[0].category, createdAt,
  }, ...demo.transactions];

  const goals = demo.goals.map(goal => {
    if (goal.id !== quest.goalId) return goal;
    const progress = goal.progress;
    const done = progress.done + 1;
    return { ...goal, progress: { ...progress, done, earned: progress.earned + quest.reward, percent: Math.round(done / progress.total * 100) } };
  });
  return {
    ...demo, totals: ledgerTotals(transactions), transactions, goals, earnedToday: demo.earnedToday + quest.reward,
    quests: demo.quests.map(item => item.id === id ? { ...item, status: 'done', completedAt: createdAt } : item),
  };
}
