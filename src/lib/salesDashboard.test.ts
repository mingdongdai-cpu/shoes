import assert from 'node:assert/strict';
import test from 'node:test';
import { buildYearSeries } from './salesDashboard';

const sales = new Map([
  ['2026-03', 60],
  ['2026-11', 160],
  ['2026-12', 200],
  ['2027-01', 150],
  ['2027-03', 30]
]);

test('year series compares January with the previous December and each month with the same month last year', () => {
  const series = buildYearSeries(sales, 2027, 3, null);
  assert.equal(series[0].mom, -25);
  assert.equal(series[0].yoy, null);
  assert.equal(series[0].previousYearSalesTotal, null);
  assert.equal(series[1].salesTotal, 0);
  assert.equal(series[1].mom, -100);
  assert.equal(series[2].mom, null);
  assert.equal(series[2].previousYearSalesTotal, 60);
  assert.equal(series[2].yoy, -50);
});

test('the month in progress is compared with the same days of the previous month and of last year', () => {
  const series = buildYearSeries(sales, 2027, 3, { monthKey: '2027-03', previousMonthToDate: 0, lastYearToDate: 20 });
  assert.equal(series[2].mom, null);
  assert.equal(series[2].yoy, 50);
});

test('a past year shows all twelve months', () => {
  const series = buildYearSeries(sales, 2026, 12, null);
  assert.equal(series.length, 12);
  assert.equal(series[11].mom, 25);
  assert.equal(series[0].mom, null);
});
