import type { Calendar, PayPlan, PayRate } from '../lib/types';
import { newRate, stipendPerMonth, stipendPerWeek } from '../lib/pay';
import { Icon } from './Modal';

const usd = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

type PayKind = 'none' | 'rates' | 'stipend';

/** How one job pays: shift-type rates (hourly or per shift) or a fixed stipend. */
export function PayEditor({ calendar, onChange }: { calendar: Calendar; onChange: (pay: PayPlan | undefined) => void }) {
  const pay = calendar.pay;
  const kind: PayKind = pay?.type ?? 'none';
  const amountInput = (value: number, set: (n: number) => void, label: string) => (
    <label className="rate">
      $
      <input type="number" min={0} step={0.25} inputMode="decimal" value={value || ''} placeholder="0" onChange={(e) => set(Math.max(0, Number(e.target.value) || 0))} aria-label={label} />
    </label>
  );
  const setRates = (rates: PayRate[]) => onChange({ type: 'rates', rates });

  return (
    <div className="pay-editor">
      <label className="field inline">
        <span>Pay</span>
        <select
          value={kind}
          aria-label={`How ${calendar.name} pays`}
          onChange={(e) => {
            const k = e.target.value as PayKind;
            if (k === 'none') onChange(undefined);
            else if (k === 'rates') onChange({ type: 'rates', rates: [newRate()] });
            else onChange({ type: 'stipend', amount: 0, period: 'month' });
          }}
        >
          <option value="none">Not tracked</option>
          <option value="rates">By the hour / shift</option>
          <option value="stipend">Fixed stipend</option>
        </select>
      </label>

      {pay?.type === 'rates' && (
        <>
          <ul className="rate-list">
            {pay.rates.map((r, i) => {
              const update = (patch: Partial<PayRate>) => setRates(pay.rates.map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
              return (
                <li key={r.id}>
                  <input className="grow" value={r.name} onChange={(e) => update({ name: e.target.value })} aria-label="Shift type name" placeholder="Shift type, e.g. Lead" maxLength={40} />
                  {amountInput(r.amount, (amount) => update({ amount }), `${r.name || 'Rate'} amount`)}
                  <select value={r.per} onChange={(e) => update({ per: e.target.value as PayRate['per'] })} aria-label={`${r.name || 'Rate'} unit`}>
                    <option value="hour">per hour</option>
                    <option value="shift">per shift</option>
                  </select>
                  {i === 0 && pay.rates.length > 1 ? <span className="tag" title="New shifts use this rate unless you pick another">default</span> : <span className="tag-spacer" />}
                  <button type="button" className="icon-btn small" aria-label={`Remove ${r.name || 'rate'}`} disabled={pay.rates.length <= 1} onClick={() => setRates(pay.rates.filter((x) => x.id !== r.id))}>
                    <Icon name="close" size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn btn-text small" onClick={() => setRates([...pay.rates, newRate('', 0)])}>
            <Icon name="plus" size={16} /> Add a pay rate
          </button>
          {pay.rates.length > 1 && <p className="hint">Pick the rate for each shift in the event editor. Shifts without one use the first rate.</p>}
        </>
      )}

      {pay?.type === 'stipend' && (
        <div className="rate-list">
          <div className="stipend-row">
            {amountInput(pay.amount, (amount) => onChange({ ...pay, amount }), `${calendar.name} stipend amount`)}
            <select value={pay.period} onChange={(e) => onChange({ ...pay, period: e.target.value as 'month' | 'week' })} aria-label="Stipend period">
              <option value="month">per month</option>
              <option value="week">per week</option>
            </select>
          </div>
          {pay.amount > 0 && (
            <p className="hint">
              Counted as about {usd(stipendPerWeek(pay))} a week ({usd(stipendPerMonth(pay))} a month), no matter how many hours you work. The weekly review also shows what that works out to per hour.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
