import { Text, View } from 'react-native';

import { Field } from '@/features/life-bank/ui';
import { coachResources, type CoachMission } from '@/services/coach';

import { Action } from './interactions';
import { gap, typography } from './theme';

export function CoachMissionEditor({ value, onChange, onSave, onCancel, disabled }: {
  value: CoachMission; onChange: (value: CoachMission) => void;
  onSave: (value: CoachMission) => void; onCancel: () => void; disabled?: boolean;
}) {
  function set<K extends keyof CoachMission>(key: K, next: CoachMission[K]) {
    onChange({ ...value, [key]: next });
  }
  return <View style={{ gap: gap(2) }}>
    <Field label="ミッション名" value={value.title} maxLength={80} onChangeText={text => set('title', text)} editable={!disabled} />
    <Field label="目的" value={value.objective} maxLength={160} onChangeText={text => set('objective', text)} editable={!disabled} />
    <Field label="取り組む理由" value={value.why} maxLength={160} onChangeText={text => set('why', text)} editable={!disabled} />
    <Field label="手順（1行に1つ、2〜6個）" value={value.instructions.join('\n')} multiline maxLength={965}
      onChangeText={text => set('instructions', text.split('\n'))} editable={!disabled} />
    <Field label="成果物" value={value.output} maxLength={160} onChangeText={text => set('output', text)} editable={!disabled} />
    <Field label="完了条件" value={value.doneWhen} maxLength={160} onChangeText={text => set('doneWhen', text)} editable={!disabled} />
    <Field label="予定日（YYYY-MM-DD）" value={value.date} maxLength={10}
      onChangeText={text => set('date', text)} editable={!disabled} />
    <Field label={value.role === 'focus' ? '集中タイマー（30分）' : '目安の時間（分）'}
      value={String(value.minutes || '')} inputMode="numeric" maxLength={3}
      onChangeText={text => { if (/^\d*$/.test(text)) set('minutes', Number(text)); }} editable={!disabled && value.role !== 'focus'} />
    <Text style={typography.strong}>難易度</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: gap(1) }}>
      {(['beginner', 'intermediate', 'advanced'] as const).map((level, index) =>
        <Action key={level} label={['入門', '中級', '応用'][index]} kind={value.level === level ? 'primary' : 'secondary'}
          disabled={disabled} onPress={() => set('level', level)} />)}
    </View>
    <Text style={typography.strong}>学習教材</Text>
    <Action label={value.resourceId ? '教材を外して検索に切り替える' : '選択中　教材を検索'} kind="text"
      disabled={disabled} onPress={() => onChange({ ...value, resourceId: '', brokenResource: false })} />
    {coachResources.map(resource => <Action key={resource.id} label={resource.title}
      kind={value.resourceId === resource.id ? 'primary' : 'secondary'} disabled={disabled}
      onPress={() => onChange({ ...value, resourceId: resource.id, brokenResource: false })} />)}
    {!!value.resourceId && <Action label={value.brokenResource ? 'リンクを復元する' : '開けないので検索に切り替える'}
      kind="text" disabled={disabled} onPress={() => set('brokenResource', !value.brokenResource)} />}
    <Field label="教材の使い方" value={value.resourceFocus} maxLength={120} onChangeText={text => set('resourceFocus', text)} editable={!disabled} />
    <Field label="AI学習プロンプト" value={value.learningPrompt} multiline maxLength={600}
      onChangeText={text => set('learningPrompt', text)} editable={!disabled} />
    <Action label="ミッション案を更新" kind="primary" disabled={disabled}
      onPress={() => onSave({ ...value, instructions: value.instructions.map(line => line.trim()).filter(Boolean) })} />
    <Action label="編集を取り消す" kind="text" disabled={disabled} onPress={onCancel} />
  </View>;
}
