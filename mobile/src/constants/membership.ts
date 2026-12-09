export const membershipRules = {
  version: 1,
  timezone: 'Asia/Tokyo',
  tiers: [
    { name: 'CLASSIC', missions: 0, minutes: 0, monthlyReward: 0 },
    { name: 'SILVER', missions: 5, minutes: 60, monthlyReward: 500 },
    { name: 'GOLD', missions: 10, minutes: 120, monthlyReward: 3000 },
    { name: 'PLATINUM', missions: 20, minutes: 240, monthlyReward: 8000 },
    { name: 'BLACK', missions: 30, minutes: 400, monthlyReward: 15000 },
  ],
} as const;

export type MembershipTier = typeof membershipRules.tiers[number]['name'];
// Keep the activity bound shared by the timer and database.
export const maxMissionMinutes = 600;
export const maxMissionActivityMs = maxMissionMinutes * 60_000;
