export function coachTimelineUsesColumns(width: number, fontScale: number) {
  return width >= 292 && fontScale <= 1.25;
}

export function coachTimelineTip({ length, viewport, contentHeight, scrollY, origin, reducedMotion }: {
  length: number; viewport: number; contentHeight: number; scrollY: number; origin: number; reducedMotion: boolean;
}) {
  'worklet';
  const scrollMax = Math.max(0, contentHeight - viewport);
  const current = Math.max(0, scrollY);
  const bottom = contentHeight > 0 && viewport > 0 && current >= scrollMax - 3;
  if (reducedMotion || bottom) return length;
  return Math.max(0, Math.min(length, current + viewport * 0.6 - origin));
}
