export function localDate(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function dateIndex(date: string): number {
  return Number(date.replaceAll('-', '')) % 7;
}

export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type GoalPeriod = { startDate: string; deadline: string };

export function goalPeriodLabel({ startDate, deadline }: GoalPeriod): string {
  if (startDate && deadline) return `${startDate} 〜 ${deadline}`;
  if (startDate) return `開始日 ${startDate}`;
  return deadline ? `期限 ${deadline}` : '';
}
