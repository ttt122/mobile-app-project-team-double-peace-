import { maxMissionActivityMs, membershipRules, type MembershipTier } from '../constants/membership.ts';
import type { membershipRepository, MembershipRow } from '../data/membership-repository.ts';

type Repository = ReturnType<typeof membershipRepository>;
const tiers = membershipRules.tiers;
const jstOffsetMs = 9 * 60 * 60 * 1000;

export type MembershipChange = { id: number; from: MembershipTier; to: MembershipTier; promotion: boolean };
export type MembershipSnapshot = {
  tier: MembershipTier;
  memberSuffix: string;
  next: typeof tiers[number] | null;
  missions: number;
  durationMs: number;
  monthly: {
    earned: number; required: number; remaining: number; deadline: string;
    status: 'none' | 'grace' | 'met' | 'in-progress';
  };
  recovery: { earned: number; required: number; freshMissions: number } | null;
  change: MembershipChange | null;
};

function monthIndex(now: Date) {
  // The persisted policy is JST. Use UTC arithmetic with its fixed offset.
  const jst = new Date(now.getTime() + jstOffsetMs);
  return jst.getUTCFullYear() * 12 + jst.getUTCMonth();
}

function monthStart(month: number) {
  return Date.UTC(Math.floor(month / 12), month % 12, 1) - jstOffsetMs;
}

export async function evaluateMembership(repo: Repository, now: Date): Promise<MembershipRow> {
  const month = monthIndex(now);
  const existing = await repo.get();
  if (!existing) {
    const initial = { tier: 0, timezone: membershipRules.timezone, monthCursor: month,
      graceMonth: -1, recoveryCeiling: 0, recoveryAfterId: 0 };
    await repo.save(initial);
    const created = await repo.get();
    if (!created) throw new Error('SQLite did not return the membership');
    return created;
  }
  const state = { ...existing };
  for (let cursor = state.monthCursor; cursor < month; cursor += 1) {
    const from = state.tier;
    const required = cursor === state.graceMonth ? 0 : tiers[from].monthlyReward;
    const { reward } = await repo.monthTotals(monthStart(cursor), monthStart(cursor + 1));
    if (from > 0 && reward < required) {
      state.tier -= 1;
      state.recoveryCeiling = Math.max(from, state.recoveryCeiling);
      state.recoveryAfterId = await repo.watermark();
      await repo.recordChange(from, state.tier, cursor);
    }
    await repo.recordMonth(cursor, from, state.tier, reward, required);
  }
  if (month > state.monthCursor) {
    state.monthCursor = month;
    await repo.save(state);
  }
  return state;
}

export async function recordMembershipCompletion(
  repo: Repository, state: MembershipRow, refKey: string, durationMs: number, now: Date,
) {
  if (!Number.isSafeInteger(durationMs) || durationMs < 0 || durationMs > maxMissionActivityMs) {
    throw new RangeError('Invalid mission activity duration');
  }
  await repo.recordActivity(refKey, durationMs);
  const month = monthIndex(now);
  const next = tiers[state.tier + 1];
  if (!next || month < state.monthCursor) return;
  const lifetime = await repo.lifetime(now.getTime());
  if (lifetime.missions < next.missions || lifetime.durationMs < next.minutes * 60_000) return;

  if (state.tier < state.recoveryCeiling) {
    const fresh = await repo.monthTotals(monthStart(month), now.getTime() + 1, state.recoveryAfterId);
    if (!fresh.missions || fresh.reward < next.monthlyReward) return;
  }
  const tier = state.tier + 1;
  await repo.save({ ...state, tier, graceMonth: month,
    recoveryCeiling: tier < state.recoveryCeiling ? state.recoveryCeiling : 0,
    recoveryAfterId: tier < state.recoveryCeiling ? await repo.watermark() : 0 });
  await repo.recordChange(state.tier, tier, month);
}

export async function readMembership(repo: Repository, now: Date): Promise<MembershipSnapshot> {
  const state = await evaluateMembership(repo, now);
  const month = state.monthCursor;
  const end = Math.min(monthStart(month + 1), now.getTime() + 1);
  const next = tiers[state.tier + 1] ?? null;
  const { reward: earned } = await repo.monthTotals(monthStart(month), end);
  const required = tiers[state.tier].monthlyReward;
  const { missions, durationMs } = await repo.lifetime(now.getTime());
  const grace = month === state.graceMonth && required > 0;
  const fresh = next && state.tier < state.recoveryCeiling
    ? await repo.monthTotals(monthStart(month), end, state.recoveryAfterId) : null;
  const pending = await repo.pendingChange();
  return {
    tier: tiers[state.tier].name, memberSuffix: state.memberSuffix, next, missions, durationMs,
    monthly: {
      earned, required, remaining: grace ? 0 : Math.max(0, required - earned),
      deadline: new Date(monthStart(month + 1) + jstOffsetMs - 1).toISOString().slice(0, 10),
      status: required === 0 ? 'none' : grace ? 'grace' : earned >= required ? 'met' : 'in-progress',
    },
    recovery: fresh && next ? { earned: fresh.reward, required: next.monthlyReward, freshMissions: fresh.missions } : null,
    change: pending ? { id: pending.id, from: tiers[pending.fromTier].name, to: tiers[pending.toTier].name,
      promotion: pending.toTier > pending.fromTier } : null,
  };
}
