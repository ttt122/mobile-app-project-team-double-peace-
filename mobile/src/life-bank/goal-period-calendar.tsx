// Inspired by Lucian UX/UI Prompt #030 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#030
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInLeft, FadeInRight } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { localDate, type GoalPeriod } from '@/services/date';

import { Press } from './interactions';
import { useLifeBank } from './session';
import { corner, gap, palette, typography } from './theme';

const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
const dayLabel = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
const fieldLabel = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric' });
const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
const enterNext = FadeInRight.duration(450).easing(ease)
  .withInitialValues({ opacity: 0.35, transform: [{ translateX: 32 }] });
const enterPrevious = FadeInLeft.duration(450).easing(ease)
  .withInitialValues({ opacity: 0.35, transform: [{ translateX: -32 }] });
const arrows: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const web = Platform.OS === 'web';
const yearsPerPage = 12;
const lastYear = 9999; // Goal periods use four-digit YYYY-MM-DD dates.

function dateOf(key: string) {
  return new Date(`${key}T12:00:00`);
}

function monthOf(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1, 12);
}

export function GoalPeriodCalendar({ onApply, onSkip }: {
  onApply: (period: GoalPeriod) => void;
  onSkip: () => void;
}) {
  const { reducedMotion } = useLifeBank();
  const [today] = useState(() => localDate());
  const [month, setMonth] = useState(() => monthOf(dateOf(today)));
  const firstYear = Number(today.slice(0, 4));
  const [choosingYear, setChoosingYear] = useState(false);
  const [firstYearOnPage, setFirstYearOnPage] = useState(firstYear);
  const [direction, setDirection] = useState(0);
  const [period, setPeriod] = useState<GoalPeriod>({ startDate: '', deadline: '' });
  const [preview, setPreview] = useState('');
  const [focusDay, setFocusDay] = useState(today);
  const focusRequest = useRef('');
  const dayRefs = useRef(new Map<string, ComponentRef<typeof Pressable>>());
  const { startDate, deadline } = period;
  const monthKey = localDate(month);
  const displayedYear = month.getFullYear();
  const previousEnabled = choosingYear ? firstYearOnPage > firstYear : monthKey.slice(0, 7) > today.slice(0, 7);
  const nextEnabled = choosingYear ? firstYearOnPage + yearsPerPage <= lastYear : monthKey.slice(0, 7) < '9999-12';
  const end = deadline || (startDate ? preview : '');
  const low = end && end < startDate ? end : startDate;
  const high = end && end < startDate ? startDate : end;
  const totalDays = deadline ? (Date.parse(deadline) - Date.parse(startDate)) / 86_400_000 + 1 : 0;
  const { ink, goldInk: accent, surface, goldSoft: band } = palette;
  const onAccent = surface;

  useEffect(() => {
    if (focusRequest.current === focusDay) {
      dayRefs.current.get(focusDay)?.focus();
      focusRequest.current = '';
    }
  }, [focusDay, monthKey]);

  function choose(day: string) {
    setPreview('');
    setFocusDay(day);
    if (!startDate || deadline) setPeriod({ startDate: day, deadline: '' });
    else setPeriod(day < startDate ? { startDate: day, deadline: startDate } : { startDate, deadline: day });
  }

  function showMonth(next: Date) {
    setDirection(Math.sign(next.getTime() - month.getTime()));
    setMonth(next);
    setPreview('');
    const first = localDate(next);
    setFocusDay(first < today ? today : first);
  }

  function browse(offset: number) {
    if (choosingYear) {
      setFirstYearOnPage(current => current + offset * yearsPerPage);
    } else {
      showMonth(monthOf(month, offset));
    }
  }

  function toggleYearPicker() {
    if (!choosingYear) {
      setFirstYearOnPage(firstYear + Math.floor((displayedYear - firstYear) / yearsPerPage) * yearsPerPage);
      setPreview('');
    }
    setChoosingYear(!choosingYear);
  }

  function chooseYear(year: number) {
    const firstMonth = year === firstYear ? dateOf(today).getMonth() : 0;
    showMonth(new Date(year, Math.max(month.getMonth(), firstMonth), 1, 12));
    setChoosingYear(false);
  }

  function moveFocus(key: string, day: string, preventDefault: () => void) {
    const offset = arrows[key];
    if (offset === undefined) return;
    preventDefault();
    const date = dateOf(day);
    date.setDate(date.getDate() + offset);
    const next = localDate(date);
    if (next < today) return;
    if (next.slice(0, 7) !== monthKey.slice(0, 7)) {
      setDirection(Math.sign(offset));
      setMonth(monthOf(date));
    }
    focusRequest.current = next;
    setFocusDay(next);
    if (startDate && !deadline) setPreview(next);
  }

  const entering = reducedMotion || !direction ? undefined : direction > 0 ? enterNext : enterPrevious;

  return (
    <View style={styles.calendar} testID="goal-period-calendar">
      <View style={styles.fields}>
        {[{ label: '開始日', date: startDate, active: !startDate || !!deadline },
          { label: '終了日', date: deadline, active: !!startDate && !deadline }].map(field => (
          <View key={field.label} style={[styles.field, { backgroundColor: surface },
            field.active && { borderColor: accent }]}>
            <Text style={[typography.small, { color: accent }]}>{field.label}</Text>
            <Text style={[typography.strong, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {field.date ? fieldLabel.format(dateOf(field.date)) : '日付を選ぶ'}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.monthRow}>
        <View style={styles.monthTitle}>
          <Press accessibilityLabel={choosingYear ? '年の選択を閉じる' : `${displayedYear}年。表示する年を選ぶ`}
            accessibilityState={{ expanded: choosingYear }} onPress={toggleYearPicker}
            style={[styles.yearToggle, { backgroundColor: band }]}>
            <Text style={[typography.section, { color: accent }]}>{displayedYear}年</Text>
            <Svg width={14} height={14} viewBox="0 0 16 16" aria-hidden>
              <Path d={choosingYear ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} fill="none"
                stroke={accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Press>
          {!choosingYear && <Text accessibilityLiveRegion="polite" style={[typography.section, { color: ink }]}>
            {month.getMonth() + 1}月
          </Text>}
        </View>
        <View style={styles.monthButtons}>
          {[-1, 1].map(offset => {
            const disabled = offset < 0 ? !previousEnabled : !nextEnabled;
            const label = choosingYear ? (offset < 0 ? '前の年一覧' : '次の年一覧') : (offset < 0 ? '前の月' : '次の月');
            return <Press key={offset} accessibilityLabel={label} accessibilityState={{ disabled }}
              disabled={disabled} onPress={() => browse(offset)}
              style={[styles.monthButton, { backgroundColor: surface }, disabled && styles.disabled]}>
              <Svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
                <Path d={offset < 0 ? 'M10 3.5L5.5 8l4.5 4.5' : 'M6 3.5L10.5 8 6 12.5'}
                  fill="none" stroke={ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </Press>;
          })}
        </View>
      </View>
      {choosingYear && <View style={styles.yearPicker}>
        <Text accessibilityRole="header" style={[typography.small, { color: ink }]}>表示する年を選ぶ</Text>
        <View style={styles.yearGrid}>
          {Array.from({ length: Math.min(yearsPerPage, lastYear - firstYearOnPage + 1) }, (_, index) => {
            const year = firstYearOnPage + index;
            const selected = year === displayedYear;
            return <Press key={year} accessibilityLabel={`${year}年を表示`} accessibilityState={{ selected }}
              onPress={() => chooseYear(year)}
              style={[styles.yearOption, { backgroundColor: selected ? accent : surface }]}>
              <Text style={[typography.strong, { color: selected ? onAccent : ink }]}>{year}年</Text>
            </Press>;
          })}
        </View>
      </View>}
      {!choosingYear && <View style={styles.week} aria-hidden>
        {weekdays.map((day, index) => (
          <Text key={day} style={[typography.small, styles.weekday,
            { color: index === 0 ? palette.danger : accent }]}>{day}</Text>
        ))}
      </View>}
      {!choosingYear && <View style={styles.grid}>
        <Animated.View key={monthKey} entering={entering}>
          {Array.from({ length: 6 }, (_, week) => (
            <View key={week} style={styles.week}>
              {weekdays.map((weekday, column) => {
                const number = week * 7 + column - month.getDay() + 1;
                const date = new Date(month.getFullYear(), month.getMonth(), number, 12);
                if (date.getMonth() !== month.getMonth()) return <View key={weekday} style={styles.cell} />;
                const day = localDate(date);
                const disabled = day < today;
                const selected = day === startDate || day === deadline;
                const inRange = Boolean(low && high && day >= low && day <= high && low !== high);
                return (
                  <Pressable key={weekday} ref={button => {
                    if (button) dayRefs.current.set(day, button);
                    else dayRefs.current.delete(day);
                  }}
                    testID={`goal-period-day-${day}`} accessibilityRole="button"
                    accessibilityLabel={`${dayLabel.format(date)}${day === startDate ? '、開始日' : ''}${day === deadline ? '、終了日' : ''}`}
                    accessibilityState={{ disabled, selected }} disabled={disabled}
                    tabIndex={web ? focusDay === day ? 0 : -1 : undefined}
                    onKeyDown={web ? event => moveFocus(event.nativeEvent.key, day, () => event.preventDefault()) : undefined}
                    onFocus={() => {
                      setFocusDay(day);
                      if (web && startDate && !deadline) setPreview(day);
                    }}
                    onHoverIn={() => { if (startDate && !deadline) setPreview(day); }}
                    onHoverOut={() => setPreview('')}
                    onPress={() => choose(day)}
                    style={styles.cell}>
                    {inRange && <View pointerEvents="none" style={[styles.band, { backgroundColor: band },
                      column === 0 && styles.bandRowStart, column === 6 && styles.bandRowEnd,
                      day === low && { left: '50%' }, day === high && { right: '50%' }]} />}
                    <View style={styles.dayCircle}>
                      {selected && <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}
                        viewBox="0 0 36 36" aria-hidden><Circle cx={18} cy={18} r={18} fill={accent} /></Svg>}
                      <Text style={[typography.number, styles.dayText,
                        { color: selected ? onAccent : ink }, disabled && styles.disabled]}>{number}</Text>
                      {day === today && <View style={[styles.today, { backgroundColor: selected ? onAccent : accent }]} />}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </Animated.View>
      </View>}
      <View style={[styles.footer, { borderTopColor: band }]}>
        <Text accessibilityLiveRegion="polite" style={[typography.small, styles.summary, { color: ink }]}>
          {totalDays ? `${totalDays}日間` : startDate ? '終了日を選んでください' : '開始日を選んでください'}
        </Text>
        <Press accessibilityLabel="期間を決定" disabled={!deadline} onPress={() => onApply(period)}
          style={[styles.apply, { backgroundColor: accent }, !deadline && styles.disabled]}>
          <Text style={[typography.strong, { color: onAccent }]}>決定</Text>
        </Press>
      </View>
      <Press accessibilityLabel="期間は未定" onPress={onSkip} style={styles.skip}>
        <Text style={[typography.small, { color: accent }]}>期間は未定</Text>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { padding: gap(2), borderWidth: 1, borderColor: palette.line, borderRadius: corner.panel,
    backgroundColor: palette.surface },
  fields: { flexDirection: 'row', gap: gap(2), marginBottom: gap(2) },
  field: { flex: 1, padding: gap(2), borderWidth: 1, borderColor: 'transparent', borderRadius: corner.control },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: gap(1) },
  monthTitle: { flexDirection: 'row', alignItems: 'center', gap: gap(2), flexShrink: 1 },
  yearToggle: { flexDirection: 'row', alignItems: 'center', gap: gap(1), minHeight: 44,
    paddingHorizontal: gap(2), borderRadius: corner.control },
  yearPicker: { gap: gap(2), paddingHorizontal: gap(1), paddingBottom: gap(2) },
  yearGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: gap(2) },
  yearOption: { width: '31%', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: corner.control },
  monthButtons: { flexDirection: 'row', gap: gap(1) },
  monthButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: gap(1) },
  grid: { overflow: 'hidden' },
  cell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  band: { position: 'absolute', left: 0, right: 0, top: 5, bottom: 5 },
  bandRowStart: { borderTopLeftRadius: 9, borderBottomLeftRadius: 9 },
  bandRowEnd: { borderTopRightRadius: 9, borderBottomRightRadius: 9 },
  dayCircle: { width: '94%', maxWidth: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15, fontWeight: '600' },
  today: { position: 'absolute', bottom: 4, width: 3, height: 3, borderRadius: 2 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: gap(2), borderTopWidth: 1,
    paddingTop: gap(2), marginTop: gap(1) },
  summary: { flex: 1 },
  apply: { minHeight: 44, minWidth: 68, alignItems: 'center', justifyContent: 'center', borderRadius: corner.control },
  skip: { alignSelf: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: gap(3) },
  disabled: { opacity: 0.42 },
});
