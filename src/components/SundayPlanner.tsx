import { useMemo, useState } from 'react';
import type { AppState, ChoreTemplate, Occurrence } from '../lib/types';
import type { EventDraft } from '../lib/editing';
import { addDays, addMinutes, formatDay, formatDuration, formatLocal, formatTime, parseLocal, timeOf, toDateKey, uid, combine } from '../lib/dates';
import { expandAll } from '../lib/recurrence';
import { autoScheduleChores, findConflicts, totalsByCalendar, type ChoreProposal } from '../lib/planning';
import { Icon, Modal } from './Modal';

interface Props {
  state: AppState;
  initialWeekStart: Date;
  onAddShift: (calendarId: string, dateKey: string) => void;
  onOpenOccurrence: (o: Occurrence) => void;
  addEvents: (drafts: EventDraft[]) => void;
  onFinish: (weekKey: string) => void;
  onExport: () => void;
  onClose: () => void;
  notify: (message: string) => void;
}

type Step = 0 | 1 | 2;
const STEPS = ['Shifts', 'Errands', 'Review'];
const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/**
 * The weekly planning ritual:
 *  1. Shifts — see each job's shifts for the week, add missing ones, or copy last week.
 *  2. Errands — pick chores (laundry, groceries…) and auto-fit them into free time.
 *  3. Review — hours and pay per job, overlaps, and export to the phone calendar.
 */
export function SundayPlanner(p: Props) {
  const [step, setStep] = useState<Step>(0);
  const [weekStart, setWeekStart] = useState(p.initialWeekStart);
  const weekKey = toDateKey(weekStart);
  const { calendars, events, settings } = p.state;
  const jobs = calendars.filter((c) => c.kind === 'job');
  const personal = calendars.filter((c) => c.kind === 'personal');

  const occurrences = useMemo(() => expandAll(events, weekStart, addDays(weekStart, 7)), [events, weekStart]);
  const conflicts = useMemo(() => findConflicts(occurrences, calendars), [occurrences, calendars]);
  const totals = useMemo(() => totalsByCalendar(occurrences, calendars), [occurrences, calendars]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const color = (id: string) => calendars.find((c) => c.id === id)?.color ?? '#999';

  // ---- Step 2 state ----
  const [selected, setSelected] = useState<Set<string>>(() => new Set(settings.choreTemplates.slice(0, 2).map((c) => c.id)));
  const [extra, setExtra] = useState<ChoreTemplate[]>([]);
  const [newChore, setNewChore] = useState({ title: '', minutes: 30 });
  const [proposals, setProposals] = useState<(ChoreProposal & { include: boolean })[] | null>(null);
  const [errandCalendar, setErrandCalendar] = useState(() => (personal.find((c) => c.id === 'errands') ?? personal[0] ?? calendars[0])?.id ?? '');
  const allChores = [...settings.choreTemplates, ...extra];

  const copyLastWeek = () => {
    const prev = expandAll(events, addDays(weekStart, -7), weekStart).filter((o) => !o.isRecurring && jobs.some((j) => j.id === o.calendarId));
    const existing = new Set(occurrences.map((o) => `${o.calendarId}|${o.start}`));
    const drafts: EventDraft[] = [];
    for (const o of prev) {
      const src = events.find((e) => e.id === o.eventId);
      if (!src) continue;
      const start = formatLocal(addDays(parseLocal(o.start), 7));
      if (existing.has(`${o.calendarId}|${start}`)) continue;
      drafts.push({
        calendarId: src.calendarId,
        title: src.title,
        start,
        end: formatLocal(addDays(parseLocal(o.end), 7)),
        allDay: src.allDay,
        location: src.location,
        notes: src.notes,
        reminderMinutes: src.reminderMinutes,
        payRateId: src.payRateId,
        attendance: src.attendance,
      });
    }
    if (drafts.length) p.addEvents(drafts);
    p.notify(drafts.length ? `Copied ${drafts.length} shift${drafts.length > 1 ? 's' : ''} from last week` : 'Nothing new to copy from last week');
  };

  const findTimes = () => {
    const chosen = allChores.filter((c) => selected.has(c.id));
    const result = autoScheduleChores(
      chosen,
      occurrences,
      weekStart,
      { windowStart: settings.choreWindow.start, windowEnd: settings.choreWindow.end, bufferMinutes: settings.choreBufferMinutes },
      new Date(),
    );
    setProposals(result.map((r) => ({ ...r, include: r.start !== null })));
  };

  const addChores = () => {
    if (!proposals) return;
    const drafts: EventDraft[] = proposals
      .filter((pr) => pr.include && pr.start && pr.end)
      .map((pr) => ({ calendarId: errandCalendar, title: pr.template.title, start: pr.start!, end: pr.end!, allDay: false, reminderMinutes: settings.defaultReminderMinutes }));
    if (drafts.length) {
      p.addEvents(drafts);
      p.notify(`Added ${drafts.length} errand${drafts.length > 1 ? 's' : ''} to your week`);
    }
    setProposals(null);
    setStep(2);
  };

  const moveProposal = (i: number, dateKey: string, time: string) => {
    setProposals((list) =>
      list!.map((pr, j) => {
        if (j !== i) return pr;
        const start = combine(dateKey, time);
        return { ...pr, start, end: formatLocal(addMinutes(parseLocal(start), pr.template.durationMinutes)), include: true };
      }),
    );
  };

  const weekLabel = `${formatDay(weekStart)} – ${formatDay(addDays(weekStart, 6))}`;
  const jobTotals = totals.filter((t) => t.calendar.kind === 'job');
  const workMinutes = jobTotals.reduce((s, t) => s + t.minutes, 0);
  const earnings = jobTotals.reduce((s, t) => s + (t.earnings ?? 0), 0);

  const footer = (
    <>
      {step > 0 && (
        <button type="button" className="btn btn-text" onClick={() => setStep((step - 1) as Step)}>
          Back
        </button>
      )}
      <span className="spacer" />
      {step === 0 && (
        <button type="button" className="btn btn-primary" onClick={() => setStep(1)}>
          Next: errands
        </button>
      )}
      {step === 1 &&
        (proposals ? (
          <button type="button" className="btn btn-primary" onClick={addChores}>
            Add {proposals.filter((x) => x.include && x.start).length} to calendar
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-text" onClick={() => setStep(2)}>
              Skip
            </button>
            <button type="button" className="btn btn-primary" onClick={findTimes} disabled={selected.size === 0}>
              Find times
            </button>
          </>
        ))}
      {step === 2 && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            p.onFinish(weekKey);
          }}
        >
          Finish
        </button>
      )}
    </>
  );

  return (
    <Modal title="Plan your week" size="lg" onClose={p.onClose} footer={footer}>
      <div className="planner-top">
        <div className="week-picker">
          <button type="button" className="icon-btn small" aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))}>
            <Icon name="left" size={18} />
          </button>
          <strong>{weekLabel}</strong>
          <button type="button" className="icon-btn small" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}>
            <Icon name="right" size={18} />
          </button>
        </div>
        <ol className="stepper">
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? 'current' : i < step ? 'done' : ''}>
              <button type="button" onClick={() => setStep(i as Step)}>
                <span className="step-num">{i < step ? <Icon name="check" size={14} /> : i + 1}</span>
                {s}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <WeekStrip days={days} occurrences={occurrences} color={color} conflictKeys={new Set(conflicts.flatMap((c) => [c.a.key, c.b.key]))} onOpen={p.onOpenOccurrence} />

      {step === 0 && (
        <section>
          <div className="section-head">
            <p className="muted">Add each job's shifts for this week. Repeating shifts show up automatically.</p>
            <button type="button" className="btn btn-outline" onClick={copyLastWeek} title="Copy one-off job shifts from the previous week">
              <Icon name="copy" size={18} /> Copy last week
            </button>
          </div>
          <div className="job-cards">
            {jobs.map((job) => {
              const shifts = occurrences.filter((o) => o.calendarId === job.id);
              const total = totals.find((t) => t.calendar.id === job.id);
              return (
                <div className="job-card" key={job.id} style={{ borderTopColor: job.color }}>
                  <div className="job-card-head">
                    <strong>{job.name}</strong>
                    <span className="muted">{formatDuration(total?.minutes ?? 0)}</span>
                  </div>
                  {shifts.length === 0 ? (
                    <p className="muted small">No shifts this week.</p>
                  ) : (
                    <ul>
                      {shifts.map((o) => (
                        <li key={o.key}>
                          <button type="button" className="link-row" onClick={() => p.onOpenOccurrence(o)}>
                            <span>{formatDay(o.start)}</span>
                            <span className="muted">{o.allDay ? 'All day' : `${formatTime(o.start)} – ${formatTime(o.end)}`}</span>
                            {o.isRecurring && <Icon name="repeat" size={14} title="Repeats" />}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button type="button" className="btn btn-text small" onClick={() => p.onAddShift(job.id, weekKey)}>
                    <Icon name="plus" size={16} /> Add shift
                  </button>
                </div>
              );
            })}
          </div>
          <ConflictList conflicts={conflicts} />
        </section>
      )}

      {step === 1 && !proposals && (
        <section>
          <p className="muted">
            Pick what you need to get done. ShiftSync finds free time between {formatTime(`2000-01-01T${settings.choreWindow.start}`)} and{' '}
            {formatTime(`2000-01-01T${settings.choreWindow.end}`)}, leaving {settings.choreBufferMinutes} min around your shifts.
          </p>
          <ul className="chore-list">
            {allChores.map((c) => (
              <li key={c.id}>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={selected.has(c.id)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(c.id);
                      else next.delete(c.id);
                      setSelected(next);
                    }}
                  />
                  {c.title}
                  <span className="muted">{formatDuration(c.durationMinutes)}</span>
                </label>
              </li>
            ))}
          </ul>
          <form
            className="add-chore"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newChore.title.trim()) return;
              const chore = { id: uid(), title: newChore.title.trim(), durationMinutes: newChore.minutes };
              setExtra([...extra, chore]);
              setSelected(new Set([...selected, chore.id]));
              setNewChore({ title: '', minutes: 30 });
            }}
          >
            <input placeholder="Something else… (e.g. Pharmacy)" value={newChore.title} onChange={(e) => setNewChore({ ...newChore, title: e.target.value })} aria-label="New errand" />
            <select value={newChore.minutes} onChange={(e) => setNewChore({ ...newChore, minutes: Number(e.target.value) })} aria-label="Duration">
              {[15, 30, 45, 60, 90, 120, 180].map((m) => (
                <option key={m} value={m}>
                  {formatDuration(m)}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-outline">
              Add
            </button>
          </form>
          <label className="field inline">
            <span>Add errands to</span>
            <select value={errandCalendar} onChange={(e) => setErrandCalendar(e.target.value)}>
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}

      {step === 1 && proposals && (
        <section>
          <p className="muted">Here's where everything fits. Adjust any time, or uncheck to skip.</p>
          <ul className="proposal-list">
            {proposals.map((pr, i) => (
              <li key={pr.template.id}>
                <label className="checkbox">
                  <input type="checkbox" checked={pr.include} disabled={!pr.start} onChange={(e) => setProposals(proposals.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} />
                  <strong>{pr.template.title}</strong>
                </label>
                {pr.start ? (
                  <span className="proposal-time">
                    <select value={pr.start.slice(0, 10)} onChange={(e) => moveProposal(i, e.target.value, timeOf(pr.start!))} aria-label={`${pr.template.title} day`}>
                      {days.map((d) => (
                        <option key={toDateKey(d)} value={toDateKey(d)}>
                          {formatDay(d)}
                        </option>
                      ))}
                    </select>
                    <input type="time" step={900} value={timeOf(pr.start)} onChange={(e) => e.target.value && moveProposal(i, pr.start!.slice(0, 10), e.target.value)} aria-label={`${pr.template.title} time`} />
                    <span className="muted">to {formatTime(pr.end!)}</span>
                  </span>
                ) : (
                  <span className="warning-text">No free {formatDuration(pr.template.durationMinutes)} slot this week</span>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-text" onClick={() => setProposals(null)}>
            Change errands
          </button>
        </section>
      )}

      {step === 2 && (
        <section>
          <div className="review-grid">
            {jobTotals.map((t) => (
              <div className="stat" key={t.calendar.id} style={{ borderLeftColor: t.calendar.color }}>
                <span className="muted">{t.calendar.name}</span>
                <strong>{formatDuration(t.minutes)}</strong>
                <span className="muted small">
                  {t.count} shift{t.count === 1 ? '' : 's'}
                  {t.earnings !== undefined && !t.stipend && ` · ${money.format(t.earnings)}`}
                </span>
                {t.byRate && t.byRate.length > 1 && (
                  <ul className="rate-breakdown">
                    {t.byRate.map((r) => (
                      <li key={r.rate.id}>
                        {r.rate.per === 'shift' ? `${r.count}×` : formatDuration(r.minutes)} {r.rate.name || 'Unnamed rate'} · {money.format(r.earnings)}
                      </li>
                    ))}
                  </ul>
                )}
                {t.stipend && (
                  <span className="muted small">
                    {money.format(t.stipend.perMonth)}/mo stipend ≈ {money.format(t.stipend.perWeek)}/wk
                    {t.minutes > 0 && ` · ${money.format(t.stipend.perWeek / (t.minutes / 60))}/hr effective`}
                  </span>
                )}
              </div>
            ))}
            <div className="stat total">
              <span className="muted">Total work</span>
              <strong>{formatDuration(workMinutes)}</strong>
              {earnings > 0 && <span className="muted small">≈ {money.format(earnings)} before taxes</span>}
            </div>
          </div>
          <ConflictList conflicts={conflicts} />
          {conflicts.length === 0 && (
            <p className="ok-text">
              <Icon name="check" size={18} /> No overlapping shifts this week.
            </p>
          )}
          <div className="callout">
            <div>
              <strong>Get reminders on your iPhone</strong>
              <p className="muted small">Send this schedule to Apple Calendar so your phone alerts you before each shift, even when ShiftSync is closed.</p>
            </div>
            <button type="button" className="btn btn-outline" onClick={p.onExport}>
              <Icon name="download" size={18} /> Send to iPhone Calendar
            </button>
          </div>
        </section>
      )}
    </Modal>
  );
}

function ConflictList({ conflicts }: { conflicts: ReturnType<typeof findConflicts> }) {
  if (!conflicts.length) return null;
  return (
    <div className="conflict-box">
      <strong>
        <Icon name="warning" size={16} /> {conflicts.length} overlap{conflicts.length > 1 ? 's' : ''} to sort out
      </strong>
      <ul>
        {conflicts.map((c) => (
          <li key={`${c.a.key}|${c.b.key}`}>
            {formatDay(c.b.start)}: <b>{c.a.title}</b> ({formatTime(c.a.start)}–{formatTime(c.a.end)}) overlaps <b>{c.b.title}</b> ({formatTime(c.b.start)}–{formatTime(c.b.end)}) by{' '}
            {formatDuration(c.overlapMinutes)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function WeekStrip({ days, occurrences, color, conflictKeys, onOpen }: { days: Date[]; occurrences: Occurrence[]; color: (id: string) => string; conflictKeys: Set<string>; onOpen: (o: Occurrence) => void }) {
  return (
    <div className="week-strip" aria-label="Week overview">
      {days.map((d) => {
        const key = toDateKey(d);
        const items = occurrences.filter((o) => o.start.slice(0, 10) === key || (o.allDay && o.start.slice(0, 10) <= key && o.end.slice(0, 10) > key));
        return (
          <div key={key} className="strip-day">
            <div className="strip-head">
              <span>{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <strong>{d.getDate()}</strong>
            </div>
            {items.map((o) => (
              <button
                type="button"
                key={o.key}
                className={`strip-item${conflictKeys.has(o.key) ? ' conflict' : ''}`}
                style={{ borderLeftColor: color(o.calendarId) }}
                onClick={() => onOpen(o)}
                title={o.title}
              >
                <span className="strip-time">{o.allDay ? 'All day' : formatTime(o.start)}</span>
                <span className="strip-title">{o.title}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
