import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin, { type EventResizeDoneArg } from '@fullcalendar/interaction';
import type { DatesSetArg, DateSelectArg, DayHeaderContentArg, EventClickArg, EventDropArg, EventInput } from '@fullcalendar/core';

import { useStore } from './state/useStore';
import { useSync } from './state/useSync';
import { useMediaQuery } from './hooks/useMediaQuery';
import { useReminders } from './hooks/useReminders';
import type { Occurrence } from './lib/types';
import { draftForMove, draftFromEvent, type EventDraft, type Scope } from './lib/editing';
import { expandAll } from './lib/recurrence';
import { conflictKeys, findConflicts, totalsByCalendar, commonTimes } from './lib/planning';
import { addDays, addMinutes, combine, formatDay, formatLocal, parseLocal, planningWeekStart, startOfWeek, toDateKey } from './lib/dates';
import { textColorFor } from './lib/colors';
import { isCheckInDay } from './lib/checkins';
import { applyUpdate, onUpdateReady } from './lib/appUpdate';

import { Header, type ViewName } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { EventEditor } from './components/EventEditor';
import { EventDetails } from './components/EventDetails';
import { ScopeDialog, type ScopeRequest } from './components/ScopeDialog';
import { SundayPlanner } from './components/SundayPlanner';
import { ExportDialog } from './components/ExportDialog';
import { SettingsDialog, type SettingsTab } from './components/SettingsDialog';
import { Onboarding } from './components/Onboarding';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { CalendarDialog } from './components/CalendarDialog';
import { Toasts, type Toast } from './components/Toasts';
import { Icon } from './components/Modal';

type EditorState =
  | { mode: 'create'; draft: EventDraft }
  | { mode: 'edit'; eventId: string; occurrenceStart: string; draft: EventDraft; isRecurring: boolean };

const BANNER_KEY = 'shiftsync:bannerDismissed';

export default function App() {
  const store = useStore();
  const { state } = store;
  const { calendars, events, settings } = state;
  const isMobile = useMediaQuery('(max-width: 760px)');
  const calRef = useRef<FullCalendar>(null);

  const [view, setView] = useState<ViewName>(() => (window.matchMedia('(max-width: 760px)').matches ? 'timeGridThreeDay' : 'timeGridWeek'));
  const [title, setTitle] = useState('');
  const [range, setRange] = useState(() => ({ start: startOfWeek(new Date(), settings.weekStartsOn), end: addDays(startOfWeek(new Date(), settings.weekStartsOn), 7) }));
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [miniMonthKey, setMiniMonthKey] = useState(() => toDateKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia('(max-width: 760px)').matches);

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [details, setDetails] = useState<{ occurrence: Occurrence; anchor: DOMRect | null } | null>(null);
  const [scopeRequest, setScopeRequest] = useState<ScopeRequest | null>(null);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // The "add calendar" form; `resolve` is set when the event editor opened it and wants the new id.
  const [calendarForm, setCalendarForm] = useState<{ resolve?: (id: string | null) => void } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [bannerDismissed, setBannerDismissed] = useState(() => sessionStorage.getItem(BANNER_KEY) === toDateKey(new Date()));
  const lastCalendarId = useRef<string | null>(null);

  // ---------- toasts ----------
  const toastId = useRef(0);
  const notify = useCallback((message: string, detail?: string, action?: Toast['action'], duration?: number) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, message, detail, action, duration }]);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const sync = useSync(store, (reason) => notify('Sync turned off', reason));
  const undoAction = useMemo(() => ({ label: 'Undo', onClick: () => store.undo() }), [store]);

  // ---------- derived data ----------
  const visibleIds = useMemo(() => new Set(calendars.filter((c) => c.visible).map((c) => c.id)), [calendars]);
  const calendarById = useMemo(() => new Map(calendars.map((c) => [c.id, c])), [calendars]);
  const visibleEvents = useMemo(() => events.filter((e) => visibleIds.has(e.calendarId)), [events, visibleIds]);
  const occurrences = useMemo(() => expandAll(visibleEvents, range.start, range.end), [visibleEvents, range]);
  const conflicts = useMemo(() => findConflicts(occurrences, calendars), [occurrences, calendars]);
  const conflicted = useMemo(() => conflictKeys(conflicts), [conflicts]);

  const weekStart = useMemo(() => startOfWeek(currentDate, settings.weekStartsOn), [currentDate, settings.weekStartsOn]);
  const weekOccurrences = useMemo(() => expandAll(events, weekStart, addDays(weekStart, 7)), [events, weekStart]);
  const weekTotals = useMemo(() => totalsByCalendar(weekOccurrences, calendars), [weekOccurrences, calendars]);
  const weekConflicts = useMemo(() => findConflicts(weekOccurrences.filter((o) => visibleIds.has(o.calendarId)), calendars), [weekOccurrences, visibleIds, calendars]);

  const busyDays = useMemo(() => {
    const first = startOfWeek(parseLocal(miniMonthKey), settings.weekStartsOn);
    const set = new Set<string>();
    for (const o of expandAll(visibleEvents, first, addDays(first, 42))) set.add(o.start.slice(0, 10));
    return set;
  }, [visibleEvents, miniMonthKey, settings.weekStartsOn]);

  const planWeekKey = toDateKey(planningWeekStart(now, settings.weekStartsOn));
  const plannedThisWeek = settings.lastPlannedWeek === planWeekKey;
  // The "plan your week" banner shows all day on days with a plan check-in, until that week is planned.
  const planDayToday = settings.checkIns.some((c) => c.kind === 'plan' && isCheckInDay(c, now, settings.weekStartsOn));
  const showPlanBanner = !store.isFirstRun && planDayToday && !plannedThisWeek && !bannerDismissed;

  const fcEvents: EventInput[] = useMemo(
    () =>
      occurrences.map((o) => {
        const color = calendarById.get(o.calendarId)?.color ?? '#039be5';
        return {
          id: o.key,
          title: o.title,
          start: o.start,
          end: o.end,
          allDay: o.allDay,
          backgroundColor: color,
          borderColor: color,
          textColor: textColorFor(color),
          classNames: conflicted.has(o.key) ? ['is-conflict'] : [],
          extendedProps: { occurrence: o },
        };
      }),
    [occurrences, calendarById, conflicted],
  );

  // ---------- app updates ----------
  // Usually an update applies on its own (when no dialog is open, or when you leave the app).
  // If it arrives mid-task, offer it instead of reloading under you.
  useEffect(
    () =>
      onUpdateReady(() => {
        if (document.querySelector('.modal')) notify('A new version of ShiftSync is ready', 'It installs when you leave the app, or now.', { label: 'Update now', onClick: applyUpdate }, 60_000);
      }),
    [notify],
  );

  // ---------- clock ----------
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // ---------- reminders ----------
  useReminders(state, !store.isFirstRun, {
    onReminder: (t, body) => notify(t, body, undefined, 15_000),
    onCheckIn: (checkIn, message) => {
      // The banner covers "plan my week"; re-show it if it was dismissed earlier today.
      if (checkIn.kind === 'plan') {
        sessionStorage.removeItem(BANNER_KEY);
        setBannerDismissed(false);
        return;
      }
      const day = message.date;
      notify(message.title, message.body, day ? { label: 'View', onClick: () => jumpTo(`${day}T09:00`) } : undefined, 30_000);
    },
  });

  // ---------- calendar navigation ----------
  const api = () => calRef.current?.getApi();
  const changeView = useCallback((v: ViewName) => api()?.changeView(v), []);

  useEffect(() => {
    if (isMobile && view === 'timeGridWeek') changeView('timeGridThreeDay');
    if (!isMobile && view === 'timeGridThreeDay') changeView('timeGridWeek');
    setSidebarOpen(!isMobile);
  }, [isMobile]);

  const onMiniMonthChange = useCallback((d: Date) => setMiniMonthKey(toDateKey(d)), []);

  const onDatesSet = (arg: DatesSetArg) => {
    setRange({ start: arg.start, end: arg.end });
    setTitle(arg.view.title);
    setView(arg.view.type as ViewName);
    setCurrentDate(arg.view.calendar.getDate());
  };

  const jumpTo = (start: string) => {
    api()?.gotoDate(parseLocal(start));
    if (isMobile) setSidebarOpen(false);
  };

  // ---------- scope prompt ----------
  const askScope = (action: ScopeRequest['action'], allowed: Scope[] = ['this', 'following', 'all']) =>
    new Promise<Scope | null>((resolve) =>
      setScopeRequest({
        action,
        allowed,
        resolve: (s) => {
          setScopeRequest(null);
          resolve(s);
        },
      }),
    );

  // ---------- create / edit / delete ----------
  const defaultCalendarId = () => {
    const last = lastCalendarId.current;
    if (last && calendarById.has(last)) return last;
    return (calendars.find((c) => c.visible) ?? calendars[0])?.id ?? '';
  };

  const openCreate = (opts: { start?: string; end?: string; allDay?: boolean; calendarId?: string } = {}) => {
    let start = opts.start;
    let end = opts.end;
    if (!start) {
      const base = new Date(currentDate);
      const today = new Date();
      if (toDateKey(base) === toDateKey(today)) {
        base.setHours(today.getHours() + 1, 0, 0, 0);
      } else base.setHours(9, 0, 0, 0);
      start = formatLocal(base);
      end = formatLocal(addMinutes(base, 60));
    }
    setDetails(null);
    setEditor({
      mode: 'create',
      draft: {
        calendarId: opts.calendarId ?? defaultCalendarId(),
        title: '',
        start,
        end: end ?? formatLocal(addMinutes(parseLocal(start), 60)),
        allDay: opts.allDay ?? false,
        reminderMinutes: settings.defaultReminderMinutes,
      },
    });
  };

  const openEdit = (o: Occurrence) => {
    const event = events.find((e) => e.id === o.eventId);
    if (!event) return;
    setDetails(null);
    setEditor({ mode: 'edit', eventId: event.id, occurrenceStart: o.start, draft: draftFromEvent(event, o), isRecurring: Boolean(event.recurrence) });
  };

  const saveEditor = async (draft: EventDraft) => {
    if (!editor) return;
    lastCalendarId.current = draft.calendarId;
    // If the event lands outside the visible range, follow it there (like Google Calendar).
    const startDate = parseLocal(draft.start);
    if (startDate < range.start || startDate >= range.end) api()?.gotoDate(startDate);
    if (editor.mode === 'create') {
      store.addEvent(draft);
      setEditor(null);
      notify('Event saved', `${draft.title.trim() || '(No title)'} · ${formatDay(draft.start)}`);
      return;
    }
    let scope: Scope = 'all';
    if (editor.isRecurring) {
      const original = events.find((e) => e.id === editor.eventId);
      const ruleChanged = JSON.stringify(original?.recurrence) !== JSON.stringify(draft.recurrence);
      const chosen = await askScope('edit', ruleChanged ? ['following', 'all'] : ['this', 'following', 'all']);
      if (!chosen) return;
      scope = chosen;
    }
    store.editEvent(editor.eventId, editor.occurrenceStart, draft, scope);
    setEditor(null);
    notify('Event updated', undefined, undoAction);
  };

  const deleteOccurrence = async (o: Occurrence) => {
    const event = events.find((e) => e.id === o.eventId);
    if (!event) return;
    let scope: Scope = 'all';
    if (event.recurrence) {
      const chosen = await askScope('delete');
      if (!chosen) return;
      scope = chosen;
    }
    store.deleteEvent(event.id, o.start, scope);
    setDetails(null);
    setEditor(null);
    notify('Event deleted', undefined, undoAction);
  };

  const duplicate = (o: Occurrence) => {
    const event = events.find((e) => e.id === o.eventId);
    if (!event) return;
    setDetails(null);
    setEditor({ mode: 'create', draft: { ...draftFromEvent(event, o), recurrence: undefined } });
  };

  // ---------- FullCalendar interactions ----------
  const onSelect = (arg: DateSelectArg) => {
    api()?.unselect();
    const singleDay = toDateKey(arg.start) === toDateKey(addDays(arg.end, -1));
    if (arg.allDay && arg.view.type === 'dayGridMonth' && singleDay) {
      // Clicking a day in month view: a 9–10 AM event is more useful for shifts than an all-day one.
      const day = toDateKey(arg.start);
      return openCreate({ start: combine(day, '09:00'), end: combine(day, '10:00') });
    }
    openCreate({ start: formatLocal(arg.start), end: formatLocal(arg.end), allDay: arg.allDay });
  };

  const onEventClick = (arg: EventClickArg) => {
    arg.jsEvent.preventDefault();
    const occurrence = arg.event.extendedProps.occurrence as Occurrence;
    setDetails({ occurrence, anchor: arg.el.getBoundingClientRect() });
  };

  const onMove = async (info: EventDropArg | EventResizeDoneArg) => {
    const o = info.event.extendedProps.occurrence as Occurrence;
    const event = events.find((e) => e.id === o.eventId);
    if (!event || !info.event.start) return info.revert();
    const allDay = info.event.allDay;
    const start = formatLocal(info.event.start);
    const end = info.event.end ? formatLocal(info.event.end) : allDay ? formatLocal(addDays(info.event.start, 1)) : formatLocal(addMinutes(info.event.start, 60));
    let scope: Scope = 'all';
    if (event.recurrence) {
      const chosen = await askScope('move');
      if (!chosen) return info.revert();
      scope = chosen;
    }
    store.editEvent(event.id, o.start, draftForMove(event, o.start, start, end, allDay), scope);
    setDetails(null);
    notify('Event moved', undefined, undoAction);
  };

  const dayHeader = (arg: DayHeaderContentArg) => {
    if (arg.view.type.startsWith('timeGrid')) {
      return (
        <div className="day-head">
          <span className="dow">{arg.date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
          <span className={`dom${arg.isToday ? ' today' : ''}`}>{arg.date.getDate()}</span>
        </div>
      );
    }
    return arg.text;
  };

  // ---------- planner helpers ----------
  const addShiftFromPlanner = (calendarId: string, weekKey: string) => {
    const preset = commonTimes(events, calendarId, 1)[0] ?? { start: '09:00', end: '17:00' };
    const todayKey = toDateKey(new Date());
    const day = todayKey > weekKey && todayKey < toDateKey(addDays(parseLocal(weekKey), 7)) ? todayKey : weekKey;
    const endDay = preset.end <= preset.start ? toDateKey(addDays(parseLocal(day), 1)) : day;
    openCreate({ calendarId, start: combine(day, preset.start), end: combine(endDay, preset.end) });
  };

  // ---------- keyboard shortcuts ----------
  const anyDialog = Boolean(editor || scopeRequest || plannerOpen || exportOpen || settingsTab || shortcutsOpen || store.isFirstRun);
  const hotkeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  hotkeyRef.current = (e: KeyboardEvent) => {
    const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing && !anyDialog) {
      e.preventDefault();
      if (store.undo()) notify('Undone');
      return;
    }
    if (typing || anyDialog || details || e.metaKey || e.ctrlKey || e.altKey) return;
    const actions: Record<string, () => void> = {
      c: () => openCreate(),
      t: () => api()?.today(),
      j: () => api()?.next(),
      ArrowRight: () => api()?.next(),
      k: () => api()?.prev(),
      ArrowLeft: () => api()?.prev(),
      d: () => changeView('timeGridDay'),
      x: () => changeView('timeGridThreeDay'),
      w: () => changeView('timeGridWeek'),
      m: () => changeView('dayGridMonth'),
      a: () => changeView('listWeek'),
      p: () => setPlannerOpen(true),
      '/': () => document.getElementById('search-input')?.focus(),
      '?': () => setShortcutsOpen(true),
    };
    const action = actions[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => hotkeyRef.current(e);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const detailsEvent = details ? events.find((e) => e.id === details.occurrence.eventId) : undefined;
  const detailsConflicts = details
    ? conflicts
        .filter((c) => c.a.key === details.occurrence.key || c.b.key === details.occurrence.key)
        .map((c) => (c.a.key === details.occurrence.key ? c.b.title : c.a.title))
    : [];

  return (
    <div className={`app${sidebarOpen ? ' sidebar-open' : ''}`}>
      <Header
        title={isMobile ? currentDate.toLocaleDateString(undefined, { month: 'long' }) : title}
        view={view}
        isMobile={isMobile}
        events={visibleEvents}
        calendars={calendars}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        onToday={() => api()?.today()}
        onPrev={() => api()?.prev()}
        onNext={() => api()?.next()}
        onView={changeView}
        onPlan={() => setPlannerOpen(true)}
        onSettings={() => setSettingsTab('calendars')}
        onShortcuts={() => setShortcutsOpen(true)}
        onJumpTo={jumpTo}
      />
      <div className="layout">
        {isMobile && sidebarOpen && <div className="drawer-backdrop" onClick={() => setSidebarOpen(false)} />}
        <Sidebar
          open={sidebarOpen}
          calendars={calendars}
          selectedDate={currentDate}
          weekStartsOn={settings.weekStartsOn}
          busyDays={busyDays}
          weekTotals={weekTotals}
          weekConflicts={weekConflicts}
          weekLabel={`Week of ${formatDay(weekStart)}`}
          plannedThisWeek={plannedThisWeek}
          onCreate={() => {
            if (isMobile) setSidebarOpen(false);
            openCreate();
          }}
          onSelectDate={(d) => {
            api()?.gotoDate(d);
            if (isMobile) setSidebarOpen(false);
          }}
          onMiniMonthChange={onMiniMonthChange}
          onToggleCalendar={(id, visible) => store.updateCalendar(id, { visible })}
          onOnlyCalendar={(id) => calendars.forEach((c) => store.updateCalendar(c.id, { visible: c.id === id }))}
          onPlan={() => setPlannerOpen(true)}
          onExport={() => setExportOpen(true)}
          onManageCalendars={() => setSettingsTab('calendars')}
          onAddCalendar={() => {
            if (isMobile) setSidebarOpen(false);
            setCalendarForm({});
          }}
          sync={sync}
          onSync={() => {
            if (isMobile) setSidebarOpen(false);
            setSettingsTab('sync');
          }}
          onSettings={() => {
            setSidebarOpen(false);
            setSettingsTab('calendars');
          }}
          onJumpTo={jumpTo}
        />
        <main className="main">
          {showPlanBanner && (
            <div className="banner" role="region" aria-label="Plan your week">
              <Icon name="sparkle" />
              <span>
                <strong>Planning time.</strong> Plan the week of {formatDay(parseLocal(planWeekKey))}
                <span className="banner-long">: add your shifts and fit in errands</span>.
              </span>
              <button type="button" className="btn btn-primary small" onClick={() => setPlannerOpen(true)}>
                Plan now
              </button>
              <button
                type="button"
                className="btn btn-text small"
                onClick={() => {
                  sessionStorage.setItem(BANNER_KEY, toDateKey(new Date()));
                  setBannerDismissed(true);
                }}
              >
                Later
              </button>
            </div>
          )}
          <div className="calendar-wrap">
            <FullCalendar
              ref={calRef}
              plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
              initialView={view}
              headerToolbar={false}
              views={{ timeGridThreeDay: { type: 'timeGrid', duration: { days: 3 } } }}
              firstDay={settings.weekStartsOn}
              height="100%"
              expandRows
              nowIndicator
              editable
              selectable
              selectMirror
              dayMaxEvents
              fixedWeekCount={false}
              allDayText=""
              scrollTime="06:30:00"
              slotDuration="00:30:00"
              selectLongPressDelay={300}
              eventLongPressDelay={300}
              slotLabelFormat={{ hour: 'numeric', meridiem: 'short' }}
              eventTimeFormat={{ hour: 'numeric', minute: '2-digit', meridiem: 'short' }}
              dayHeaderContent={dayHeader}
              events={fcEvents}
              datesSet={onDatesSet}
              select={onSelect}
              eventClick={onEventClick}
              eventDrop={(i) => void onMove(i)}
              eventResize={(i) => void onMove(i)}
              noEventsContent="Nothing scheduled. Enjoy the free time!"
            />
          </div>
        </main>
      </div>

      {isMobile && !sidebarOpen && (
        <button type="button" className="fab" onClick={() => openCreate()} aria-label="Create event">
          <Icon name="plus" size={28} />
        </button>
      )}

      {details && detailsEvent && (
        <EventDetails
          occurrence={details.occurrence}
          event={detailsEvent}
          calendar={calendarById.get(details.occurrence.calendarId)}
          anchor={details.anchor}
          conflictsWith={detailsConflicts}
          onEdit={() => openEdit(details.occurrence)}
          onDelete={() => void deleteOccurrence(details.occurrence)}
          onDuplicate={() => duplicate(details.occurrence)}
          onClose={() => setDetails(null)}
        />
      )}

      {plannerOpen && (
        <SundayPlanner
          state={state}
          initialWeekStart={planningWeekStart(new Date(), settings.weekStartsOn)}
          onAddShift={addShiftFromPlanner}
          onOpenOccurrence={openEdit}
          addEvents={store.addEvents}
          onExport={() => setExportOpen(true)}
          onFinish={(weekKey) => {
            store.updateSettings({ lastPlannedWeek: weekKey });
            setPlannerOpen(false);
            api()?.gotoDate(parseLocal(weekKey));
            notify('Week planned', 'Nice work. Your week is set.');
          }}
          onClose={() => setPlannerOpen(false)}
          notify={(m) => notify(m)}
        />
      )}

      {editor && (
        <EventEditor
          key={editor.mode === 'edit' ? `${editor.eventId}:${editor.occurrenceStart}` : 'new'}
          title={editor.mode === 'create' ? 'New event' : 'Edit event'}
          initial={editor.draft}
          calendars={calendars}
          events={events}
          onSave={(d) => void saveEditor(d)}
          onCancel={() => setEditor(null)}
          onNewCalendar={() => new Promise((resolve) => setCalendarForm({ resolve }))}
          onDelete={
            editor.mode === 'edit'
              ? () => {
                  const o = occurrences.find((x) => x.eventId === editor.eventId && x.start === editor.occurrenceStart);
                  void deleteOccurrence(o ?? { key: '', eventId: editor.eventId, calendarId: editor.draft.calendarId, title: editor.draft.title, start: editor.occurrenceStart, end: editor.draft.end, allDay: editor.draft.allDay, isRecurring: editor.isRecurring });
                }
              : undefined
          }
        />
      )}

      {exportOpen && <ExportDialog state={state} onExported={(at) => store.updateSettings({ lastExportAt: at })} onClose={() => setExportOpen(false)} notify={(m, d) => notify(m, d)} />}
      {settingsTab && <SettingsDialog store={store} sync={sync} initialTab={settingsTab} onClose={() => setSettingsTab(null)} notify={(m, d) => notify(m, d)} />}
      {calendarForm && (
        <CalendarDialog
          calendars={calendars}
          onClose={() => {
            calendarForm.resolve?.(null);
            setCalendarForm(null);
          }}
          onAdd={(draft) => {
            const created = store.addCalendar(draft);
            calendarForm.resolve?.(created.id);
            setCalendarForm(null);
            notify(`Added “${created.name}”`, draft.kind === 'job' ? 'It now counts toward your weekly hours and pay.' : undefined);
          }}
        />
      )}
      {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
      {store.isFirstRun && (
        <Onboarding
          store={store}
          sync={sync}
          onDone={({ sample, linked }) => {
            store.finishOnboarding();
            if (linked) return notify('Device linked', 'Your schedule is synced with your other device.');
            notify(sample ? 'Sample week loaded' : "You're all set", sample ? 'Load your own data anytime from Settings → Data.' : 'Tap Create or click the calendar to add your first shift.');
          }}
        />
      )}
      {scopeRequest && <ScopeDialog request={scopeRequest} />}
      <Toasts toasts={toasts} dismiss={dismissToast} />
    </div>
  );
}
