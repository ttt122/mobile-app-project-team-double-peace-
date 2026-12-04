import type { AssetRank } from '../services/leaderboard';

const namePrefixes = ['あさやけ', 'こもれび', 'みずいろ', 'ほしぞら', 'はちみつ', 'まどろみ', 'なないろ', 'つきあかり'];
const nameSuffixes = ['ペンギン', 'ラッコ', 'きつね', 'ことり', 'しろくま', 'つばめ', 'ねこ', 'たぬき'];

export type SampleAssetRank = AssetRank & { displayName: string };

export function makeSampleRanks(seed: number): SampleAssetRank[] {
  let state = seed >>> 0;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  }

  const names = namePrefixes.flatMap(prefix => nameSuffixes.map(suffix => prefix + suffix));
  const entries = Array.from({ length: 15 }, (_, index) => {
    const [displayName] = names.splice(Math.floor(random() * names.length), 1);
    const totalAssets = 50_000 + Math.floor(random() * 950_001);
    return { participant: `sample-${index + 1}`, displayName, totalAssets, isMe: false };
  });

  entries.sort((a, b) => b.totalAssets - a.totalAssets);
  let position = 0;
  return entries.map((entry, i) => {
    if (entry.totalAssets !== entries[i - 1]?.totalAssets) position = i + 1;
    return { ...entry, position };
  });
}

// Derive the same sample on web server and client and keep it stable between visits to the tab.
export const sampleRanks = makeSampleRanks(Math.floor(Date.now() / 86_400_000));
