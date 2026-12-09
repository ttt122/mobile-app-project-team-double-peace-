import { useState, type Dispatch, type SetStateAction } from 'react';
import { View } from 'react-native';

import { Action, Card, Copy, Field, styles } from '@/features/life-bank/ui';
import { aiQuestSlots, type AiPlanDraft } from '@/services/local-ai';

import { formatYen } from './overview';

export function GoalChatPlan({ aiDraft, setAiDraft, period, disabled, onSave }: {
  aiDraft: AiPlanDraft;
  setAiDraft: Dispatch<SetStateAction<AiPlanDraft | null>>;
  period: string;
  disabled: boolean;
  onSave: () => void;
}) {
  const [editAi, setEditAi] = useState(false);

  function updateAiStage(index: number, value: string) {
    setAiDraft(current => current && ({ ...current,
      stages: current.stages.map((stage, position) => position === index ? value : stage) }));
  }

  function updateAiGuidance(field: 'successCriterion' | 'reviewAction', value: string) {
    setAiDraft(current => current && ({ ...current, [field]: value }));
  }

  function updateAiSkill(index: number, value: string) {
    setAiDraft(current => {
      if (!current) return null;
      const previous = current.skills[index];
      return { ...current,
        skills: current.skills.map((skill, position) => position === index ? value : skill),
        quests: current.quests.map(quest => quest.skill === previous ? { ...quest, skill: value } : quest),
      };
    });
  }

  function updateAiQuest(index: number, field: 'title' | 'detail' | 'skill', value: string) {
    setAiDraft(current => current && ({ ...current,
      quests: current.quests.map((quest, position) => position === index ? { ...quest, [field]: value } : quest) }));
  }

  return (
    <Card>
      <Copy variant="sm" style={styles.bold}>AIの計画案を確認してください</Copy>
      {!!period && <Copy variant="sm">目標期間 {period}</Copy>}
      <Copy variant="xs" muted>所要時間・報酬・ミッション種別は既存の規則で決まります。</Copy>
      {editAi ? <Field label="達成の判定基準" value={aiDraft.successCriterion}
          onChangeText={value => updateAiGuidance('successCriterion', value)} maxLength={160} multiline />
        : <Copy variant="sm">達成の判定基準：{aiDraft.successCriterion}</Copy>}
      {editAi ? <Field label="週ごとの振り返り" value={aiDraft.reviewAction}
          onChangeText={value => updateAiGuidance('reviewAction', value)} maxLength={160} multiline />
        : <Copy variant="sm">週ごとの振り返り：{aiDraft.reviewAction}</Copy>}
      {aiDraft.stages.map((stage, index) => editAi
        ? <Field key={index} label={['長期目標', '中期目標', '短期目標', '月間目標', '週間目標'][index]}
            value={stage} onChangeText={value => updateAiStage(index, value)} maxLength={160} multiline />
        : <Copy key={index} variant="sm">{['長期', '中期', '短期', '月間', '週間'][index]}：{stage}</Copy>)}
      <Copy variant="sm" style={styles.bold}>必要なスキル</Copy>
      {aiDraft.skills.map((skill, index) => editAi
        ? <Field key={index} label={`スキル${index + 1}`} value={skill}
            onChangeText={value => updateAiSkill(index, value)} maxLength={40} />
        : <Copy key={index} variant="sm">{index + 1}. {skill}</Copy>)}
      <Copy variant="sm" style={styles.bold}>提案されたミッション</Copy>
      {aiDraft.quests.map((quest, index) => editAi
        ? <View key={index} style={{ gap: 8 }}>
            <Field label={`ミッション${index + 1}の名前`} value={quest.title}
              onChangeText={value => updateAiQuest(index, 'title', value)} maxLength={80} />
            <Field label={`ミッション${index + 1}の説明`} value={quest.detail}
              onChangeText={value => updateAiQuest(index, 'detail', value)} maxLength={200} multiline />
            <Copy variant="xs" muted>{aiQuestSlots[quest.role].minutes}分 ・ {formatYen(aiQuestSlots[quest.role].reward)}{quest.role === 'focus' ? ' ・ タイマー必須' : ''}</Copy>
            <View style={styles.row}>{aiDraft.skills.map(skill =>
              <Action key={skill} label={skill} compact selected={quest.skill === skill}
                tone={quest.skill === skill ? 'soft' : 'outline'}
                onPress={() => updateAiQuest(index, 'skill', skill)} />)}</View>
          </View>
        : <Copy key={index} variant="sm">{index + 1}. {quest.title}（{quest.skill}・{aiQuestSlots[quest.role].minutes}分・{formatYen(aiQuestSlots[quest.role].reward)}{quest.role === 'focus' ? '・タイマー' : ''}）{quest.detail}</Copy>)}
      <View style={styles.row}>
        <Action label={editAi ? '編集を終える' : '案を編集'} tone="outline" disabled={disabled} onPress={() => setEditAi(value => !value)} />
        <Action label="このAI計画で目標を作成" tone="gold" disabled={disabled} onPress={onSave} />
      </View>
    </Card>
  );
}
