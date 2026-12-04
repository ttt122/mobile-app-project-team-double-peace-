export type AssetRank = {
  position: number;
  participant: string;
  totalAssets: number;
  isMe: boolean;
};

export class LeaderboardUnavailableError extends Error {
  readonly code = 'ranking-retired';
  constructor() { super('ranking-retired'); }
}

export async function loadAssetLeaderboard(_signal?: AbortSignal): Promise<AssetRank[] | null> {
  throw new LeaderboardUnavailableError();
}

export async function publishAssetTotal(_totalAssets: number): Promise<void> {
  throw new LeaderboardUnavailableError();
}

export async function withdrawAssetTotal() {
  const { getSupabase } = await import('../lib/supabase');
  const { error } = await getSupabase().rpc('withdraw_asset_total');
  if (error) throw error;
}
