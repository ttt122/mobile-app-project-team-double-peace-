import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { coachResourceFor, type CoachMission } from '@/services/coach';

import { Action } from './interactions';
import { corner, gap, palette, typography } from './theme';

const levels = { beginner: '入門', intermediate: '中級', advanced: '応用' };

export function CoachMissionGuide({ mission }: { mission: CoachMission }) {
  const resource = coachResourceFor(mission, mission.brokenResource);
  const [feedback, setFeedback] = useState('');
  async function open(url: string) {
    try { await Linking.openURL(url); }
    catch { setFeedback('リンクを開けませんでした。端末の設定を確認してください。'); }
  }
  async function copy() {
    try {
      const copied = await Clipboard.setStringAsync(mission.learningPrompt);
      setFeedback(copied ? '学習プロンプトをコピーしました。' : 'コピーできませんでした。');
    } catch { setFeedback('コピーできませんでした。'); }
  }
  return <View style={styles.guide}>
    <Text style={typography.small}>{levels[mission.level]} ・ 目安 {mission.minutes}分</Text>
    <Text style={typography.body}>{mission.objective}</Text>
    <Text style={typography.small}>{mission.why}</Text>
    {!!mission.prerequisites && <Text style={typography.small}>前提　{mission.prerequisites}</Text>}
    {!!mission.tools.length && <Text style={typography.small}>使うもの　{mission.tools.join('、')}</Text>}
    <Text accessibilityRole="header" style={typography.strong}>取り組む手順</Text>
    {mission.instructions.map((instruction, index) =>
      <Text key={instruction} style={typography.body}>{index + 1}. {instruction}</Text>)}
    <Text style={typography.body}>成果物　{mission.output}</Text>
    <Text style={typography.strong}>完了の目安　{mission.doneWhen}</Text>
    {!!mission.tips && <Text style={typography.small}>ヒント　{mission.tips}</Text>}
    <Text style={typography.small}>次にすること　{mission.next}</Text>
    <View style={styles.section}>
      <Text accessibilityRole="header" style={typography.strong}>学習教材</Text>
      {resource.verified && <Text style={typography.small}>{resource.source} ・ {resource.language} ・ {resource.verifiedOn}確認</Text>}
      {resource.verified && !!mission.resourceFocus && <Text style={typography.small}>{mission.resourceFocus}</Text>}
      <Action label={resource.title} icon="chevron" onPress={() => { void open(resource.url); }} />
      {resource.verified && <Action label="別の教材を検索" kind="text"
        onPress={() => { void open(coachResourceFor(mission, true).url); }} />}
    </View>
    {!!mission.learningPrompt && <View style={styles.section}>
      <Text accessibilityRole="header" style={typography.strong}>AIに教えてもらう</Text>
      <Text selectable style={typography.body}>{mission.learningPrompt}</Text>
      <Action label="プロンプトをコピー" onPress={() => { void copy(); }} />
      <View style={styles.links}>
        <Action label="ChatGPTを開く" kind="text" onPress={() => { void open('https://chatgpt.com/'); }} />
        <Action label="Geminiを開く" kind="text" onPress={() => { void open('https://gemini.google.com/'); }} />
      </View>
    </View>}
    {!!feedback && <Text style={typography.small} accessibilityLiveRegion="polite">{feedback}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  guide: { gap: gap(2), padding: gap(3), borderWidth: 1, borderColor: palette.line,
    backgroundColor: palette.surface, borderRadius: corner.panel },
  section: { gap: gap(2), borderTopColor: palette.line, borderTopWidth: 1, paddingTop: gap(2) },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: gap(1) },
});
