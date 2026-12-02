export interface DashboardMonthPoint {
  monthKey: string;
  monthLabel: string;
  salesTotal: number;
  previousYearSalesTotal: number | null; // null when there is no record for that month last year
  mom: number | null;
  yoy: number | null;
}

// Sales for the month still in progress, paired with the same stretch of days in the periods it is compared with.
export interface InProgressMonthComparison {
  monthKey: string;
  previousMonthToDate: number;
  lastYearToDate: number;
}

export const toMonthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

const shiftMonthKey = (monthKey: string, months: number) => {
  const [year, month] = monthKey.split('-').map(Number);
  const shifted = new Date(year, month - 1 + months, 1);
  return toMonthKey(shifted.getFullYear(), shifted.getMonth() + 1);
};

const percentChange = (value: number, base: number | undefined) => (
  base !== undefined && base > 0 ? ((value - base) / base) * 100 : null
);

export function buildYearSeries(
  salesByMonth: ReadonlyMap<string, number>,
  year: number,
  monthCount: number,
  inProgress: InProgressMonthComparison | null
): DashboardMonthPoint[] {
  return Array.from({ length: monthCount }, (_, index) => {
    const monthKey = toMonthKey(year, index + 1);
    const salesTotal = salesByMonth.get(monthKey) ?? 0;
    const lastYearKey = shiftMonthKey(monthKey, -12);
    const isInProgress = inProgress?.monthKey === monthKey;
    return {
      monthKey,
      monthLabel: `${index + 1}月`,
      salesTotal,
      previousYearSalesTotal: salesByMonth.get(lastYearKey) ?? null,
      mom: percentChange(salesTotal, isInProgress ? inProgress.previousMonthToDate : salesByMonth.get(shiftMonthKey(monthKey, -1))),
      yoy: salesByMonth.has(lastYearKey)
        ? percentChange(salesTotal, isInProgress ? inProgress.lastYearToDate : salesByMonth.get(lastYearKey))
        : null
    };
  });
}
