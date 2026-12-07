/**
 * Pay calculations. Jobs pay in different ways:
 *   - by shift type: several named rates, each per hour or a flat amount per
 *     shift (e.g. "Tutoring" $21/hr, "Test prep" $31/hr);
 *   - a fixed stipend per month or week (e.g. an AmeriCorps living allowance),
 *     which doesn't depend on hours worked.
 * Everything here is an estimate before taxes.
 */
import type { Calendar, PayPlan, PayRate } from './types';
import { minutesBetween, uid } from './dates';

const WEEKS_PER_YEAR = 52;
const MONTHS_PER_YEAR = 12;

/** The rates a shift on this calendar can be paid at (empty for stipends / no pay). */
export function payRates(calendar: Calendar | undefined): PayRate[] {
  return calendar?.kind === 'job' && calendar.pay?.type === 'rates' ? calendar.pay.rates : [];
}

/** The rate for a shift: the one it picked, or the calendar's default (first) rate. */
export function rateFor(calendar: Calendar | undefined, payRateId?: string): PayRate | undefined {
  const rates = payRates(calendar);
  return rates.find((r) => r.id === payRateId) ?? rates[0];
}

/** Pay for one shift at a rate. */
export function shiftPay(rate: PayRate, start: string, end: string): number {
  return rate.per === 'shift' ? rate.amount : (minutesBetween(start, end) / 60) * rate.amount;
}

/** A stipend spread evenly over the weeks of the year. */
export function stipendPerWeek(plan: Extract<PayPlan, { type: 'stipend' }>): number {
  return plan.period === 'week' ? plan.amount : (plan.amount * MONTHS_PER_YEAR) / WEEKS_PER_YEAR;
}

export function stipendPerMonth(plan: Extract<PayPlan, { type: 'stipend' }>): number {
  return plan.period === 'month' ? plan.amount : (plan.amount * WEEKS_PER_YEAR) / MONTHS_PER_YEAR;
}

const money = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);

/** "$21/hr" or "$40/shift". */
export function describeRate(rate: PayRate): string {
  return `${money(rate.amount)}/${rate.per === 'hour' ? 'hr' : 'shift'}`;
}

/** Short summary of how a job pays, e.g. "$21–$31/hr" or "$1,450/mo stipend". */
export function describePay(plan: PayPlan | undefined): string {
  if (!plan) return 'Pay not tracked';
  if (plan.type === 'stipend') return `${money(plan.amount)}/${plan.period === 'month' ? 'mo' : 'wk'} stipend`;
  if (plan.rates.length === 0) return 'Pay not tracked';
  if (plan.rates.length === 1) return describeRate(plan.rates[0]!);
  return `${plan.rates.length} pay rates`;
}

export function newRate(name = 'Standard', amount = 0, per: PayRate['per'] = 'hour'): PayRate {
  return { id: uid(), name, amount, per };
}

/** A simple single-rate hourly plan (what onboarding creates). */
export function hourlyPlan(amount: number): PayPlan {
  return { type: 'rates', rates: [newRate('Standard', amount)] };
}
