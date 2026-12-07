import { useMemo, useState, useEffect } from 'react';
import { addDays, isSameDay, startOfWeek, toDateKey } from '../lib/dates';
import { Icon } from './Modal';

interface Props {
  selected: Date;
  weekStartsOn: 0 | 1;
  /** Date keys (`YYYY-MM-DD`) that have at least one event. */
  busyDays: Set<string>;
  onSelect: (date: Date) => void;
  onMonthChange?: (firstOfMonth: Date) => void;
}

/** Small month navigator for the sidebar. */
export function MiniMonth({ selected, weekStartsOn, busyDays, onSelect, onMonthChange }: Props) {
  const [month, setMonth] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  useEffect(() => setMonth(new Date(selected.getFullYear(), selected.getMonth(), 1)), [selected]);
  useEffect(() => onMonthChange?.(month), [month, onMonthChange]);

  const days = useMemo(() => {
    const first = startOfWeek(month, weekStartsOn);
    return Array.from({ length: 42 }, (_, i) => addDays(first, i));
  }, [month, weekStartsOn]);
  const today = new Date();
  const labels = Array.from({ length: 7 }, (_, i) => days[i]!.toLocaleDateString(undefined, { weekday: 'narrow' }));

  return (
    <div className="mini-month">
      <div className="mini-month-header">
        <strong>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" className="icon-btn small" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
          <Icon name="left" size={18} />
        </button>
        <button type="button" className="icon-btn small" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
          <Icon name="right" size={18} />
        </button>
      </div>
      <div className="mini-month-grid" role="grid">
        {labels.map((l, i) => (
          <span key={`l${i}`} className="mini-dow" aria-hidden>
            {l}
          </span>
        ))}
        {days.map((d) => {
          const classes = ['mini-day'];
          if (d.getMonth() !== month.getMonth()) classes.push('other');
          if (isSameDay(d, today)) classes.push('today');
          if (isSameDay(d, selected)) classes.push('selected');
          if (busyDays.has(toDateKey(d))) classes.push('busy');
          return (
            <button type="button" key={d.toISOString()} className={classes.join(' ')} onClick={() => onSelect(d)} aria-label={d.toDateString()}>
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
