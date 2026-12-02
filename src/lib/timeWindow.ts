import type { Timestamp } from 'firebase/firestore';

export type ReportPeriod = 'day' | 'week' | 'month' | 'range';

export interface TimeRange {
  start: Date;
  end: Date;
}

export function parseIsoWeek(weekValue: string): TimeRange {
  const [year, weekStr] = weekValue.split('-W');
  const y = Number.parseInt(year, 10);
  const w = Number.parseInt(weekStr, 10);
  const simple = new Date(y, 0, 1 + (w - 1) * 7);
  const dow = simple.getDay();
  const isoWeekStart = new Date(simple);
  if (dow <= 4) {
    isoWeekStart.setDate(simple.getDate() - simple.getDay() + 1);
  } else {
    isoWeekStart.setDate(simple.getDate() + 8 - simple.getDay());
  }

  const start = new Date(isoWeekStart);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

export function getPreviousMonthToDateRange(now: Date): TimeRange {
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousMonthDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  const end = new Date(start.getFullYear(), start.getMonth(), Math.min(now.getDate(), previousMonthDays), 23, 59, 59, 999);
  return { start, end };
}

// The same stretch of days, one year earlier, as the month in progress on `now`.
export function getSamePeriodLastYearRange(now: Date): TimeRange {
  const start = new Date(now.getFullYear() - 1, now.getMonth(), 1);
  const daysInMonth = new Date(now.getFullYear() - 1, now.getMonth() + 1, 0).getDate();
  const end = new Date(start.getFullYear(), start.getMonth(), Math.min(now.getDate(), daysInMonth), 23, 59, 59, 999);
  return { start, end };
}

export function getRangeByMonth(month: string): TimeRange {
  const [year, monthPart] = month.split('-');
  const y = Number.parseInt(year, 10);
  const m = Number.parseInt(monthPart, 10);
  const start = new Date(y, m - 1, 1);
  start.setHours(0, 0, 0, 0);
  const end = new Date(y, m, 0);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

export function getRangeByPeriod(
  period: ReportPeriod,
  selectedDate: string,
  selectedWeek: string,
  selectedMonth: string,
  rangeStartDate: string,
  rangeEndDate: string
): TimeRange {
  if (period === 'day') {
    const [year, month, day] = selectedDate.split('-').map((value) => Number.parseInt(value, 10));
    const start = new Date(year, month - 1, day);
    start.setHours(0, 0, 0, 0);
    const end = new Date(year, month - 1, day);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  if (period === 'week') {
    return parseIsoWeek(selectedWeek);
  }
  if (period === 'range') {
    const [startYear, startMonth, startDay] = rangeStartDate
      .split('-')
      .map((value) => Number.parseInt(value, 10));
    const [endYear, endMonth, endDay] = rangeEndDate
      .split('-')
      .map((value) => Number.parseInt(value, 10));
    const start = new Date(startYear, startMonth - 1, startDay);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endYear, endMonth - 1, endDay);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  return getRangeByMonth(selectedMonth);
}

export function timestampToDate(value: Timestamp): Date {
  return value.toDate();
}

export function isWithinRange(value: Timestamp, range: TimeRange): boolean {
  const date = timestampToDate(value);
  return date >= range.start && date <= range.end;
}

export function toLocalDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalToday(): string {
  return toLocalDateInputValue(new Date());
}

export function toIsoWeekInputValue(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${weekNo.toString().padStart(2, '0')}`;
}

export function formatDateInputValue(value: Timestamp): string {
  return toLocalDateInputValue(timestampToDate(value));
}

export function formatDateTimeLabel(value: Timestamp): string {
  const date = timestampToDate(value);
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  const hh = `${date.getHours()}`.padStart(2, '0');
  const mm = `${date.getMinutes()}`.padStart(2, '0');
  const ss = `${date.getSeconds()}`.padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
}
