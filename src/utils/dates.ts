/**
 * Local-date helpers (YYYY-MM-DD) avoiding UTC timezone shift bugs.
 */

export function formatDateToISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayDateString(): string {
  return formatDateToISO(new Date());
}

export function parseISODate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateStr: string, delta: number): string {
  const d = parseISODate(dateStr);
  d.setDate(d.getDate() + delta);
  return formatDateToISO(d);
}

export function formatShortDate(dateStr: string): string {
  const d = parseISODate(dateStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatFullDate(dateStr: string): string {
  const d = parseISODate(dateStr);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getDayLabel(dateStr: string): { weekday: string; dayNum: number } {
  const d = parseISODate(dateStr);
  return {
    weekday: d.toLocaleDateString('en-US', { weekday: 'short' }),
    dayNum: d.getDate(),
  };
}

/** Returns YYYY-MM-DD strings for the 7-day strip ending on or centered around anchorDate */
export function getWeekStrip(centerDateStr: string): string[] {
  const result: string[] = [];
  for (let offset = -5; offset <= 1; offset++) {
    result.push(addDays(centerDateStr, offset));
  }
  return result;
}

/** Checks whether dateStr is within the current calendar week (last 7 days inclusive of today) */
export function isWithinLast7Days(dateStr: string, todayStr: string = getTodayDateString()): boolean {
  const start = addDays(todayStr, -6);
  return dateStr >= start && dateStr <= todayStr;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
