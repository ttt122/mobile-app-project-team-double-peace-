import type { Quest } from '../data/models';

export function reachedHealthQuests(quests: readonly Quest[], runKm: number): Quest[] {
  return quests.filter((quest) =>
    quest.kind === 'health' && quest.status !== 'done' && quest.targetKm !== null && runKm >= quest.targetKm,
  );
}
