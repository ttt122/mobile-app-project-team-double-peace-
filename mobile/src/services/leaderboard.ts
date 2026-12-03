import { getSupabase } from '@/lib/supabase';

export type AssetRank = {
  position: number;
  participant: string;
  totalAssets: number;
  isMe: boolean;
};

export class LeaderboardUnavailableError extends Error {}

export async function loadAssetLeaderboard(signal?: AbortSignal): Promise<AssetRank[] | null> {
  const supabase = getSupabase();
  const { data: { session }, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  if (!session) return null;

  const request = supabase.rpc('get_asset_leaderboard');
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error?.code === 'PGRST202') throw new LeaderboardUnavailableError();
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid leaderboard response');

  return data.map(row => {
    const position = Number(row?.rank_position);
    const totalAssets = Number(row?.total_assets);
    if (!Number.isSafeInteger(position) || position < 1 || !Number.isSafeInteger(totalAssets) || totalAssets < 0
      || row.total_assets === null || typeof row.participant !== 'string' || typeof row.is_me !== 'boolean') {
      throw new Error('Invalid leaderboard entry');
    }
    return { position, participant: row.participant, totalAssets, isMe: row.is_me };
  });
}

export async function publishAssetTotal(totalAssets: number) {
  if (!Number.isSafeInteger(totalAssets) || totalAssets < 0) throw new Error('Invalid asset total');
  const { error } = await getSupabase().rpc('publish_asset_total', { p_total_assets: totalAssets });
  if (error) throw error;
}

export async function withdrawAssetTotal() {
  const { error } = await getSupabase().rpc('withdraw_asset_total');
  if (error) throw error;
}
