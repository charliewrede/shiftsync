# Architecture & Design Decisions

This document explains how ShiftSync is put together and why. It's meant for developers reading the code and for anyone curious about the trade-offs.

- [Overview](#overview)
- [Data model](#data-model)
- [Time: floating local date-times](#time-floating-local-date-times)
- [Recurrence](#recurrence)
- [Editing repeating events](#editing-repeating-events)
- [Planning: overlaps, totals and free-time search](#planning-overlaps-totals-and-free-time-search)
- [Notifications](#notifications)
- [Calendar export (.ics)](#calendar-export-ics)
- [State & persistence](#state--persistence)
- [Sync between devices](#sync-between-devices)
- [UI layer](#ui-layer)
- [PWA & offline](#pwa--offline)
- [Testing](#testing)
- [Deployment](#deployment)
- [Known limitations](#known-limitations)

## Overview

```
┌───────────────────────────── Browser (single device) ─────────────────────────────┐
│                                                                                    │
│  React UI (components/, App.tsx)  ──►  useStore (state/)  ──►  localStorage        │
│        │        ▲                         │                                        │
│        │        └──── derived data ◄──────┘                                        │
│        ▼                                                                           │
│  FullCalendar (grid rendering, drag & drop)                                        │
│                                                                                    │
│  lib/ (pure TypeScript, no React, no DOM*)                                         │
│   recurrence · editing · planning · ics · notifications · storage · dates         │
│                                                                                    │
│  Service worker (Workbox): offline cache, shows notifications                      │
└──────────────────────────────────────────────┬─────────────────────────────────────┘
                                               │ .ics file (user-initiated)
                                               ▼
                                   Apple / Google / Outlook Calendar
                                   (delivers alarms when the app is closed)
```

<sub>* `ics.ts` and `notifications.ts` each have one thin browser-only helper (download / show notification) at the bottom. Everything else is pure.</sub>

The key structural choice: **all domain logic lives in `src/lib` as pure functions over plain data**. React components only collect input and render results. That makes the tricky parts (recurrence, DST, splitting a series, finding free time) easy to unit-test without a browser.

There is **no application backend**: the app works fully offline on one device. The only server is an optional, tiny [sync relay](#sync-between-devices) that stores end-to-end encrypted blobs; without it configured, the sync UI is hidden.

## Data model

Defined in [`src/lib/types.ts`](../src/lib/types.ts):

```ts
AppState {
  version: 1
  calendars: Calendar[]   // jobs + personal calendars: name, color, kind, visible, pay?, remote?, order?
  events:    CalEvent[]   // the source of truth, one per one-off event or per repeating series
  settings:  Settings     // week start, reminders, check-ins, errand window/buffer/templates
}

CalEvent {
  id, calendarId, title, start, end, allDay,
  location?, notes?, reminderMinutes: number | null,
  recurrence?: { freq, interval, byWeekday?, end: never | until(date) | count(n) },
  exdates?: string[],     // skipped occurrences (by their start)
  sequence, createdAt, updatedAt
}
```

A repeating series is **one** `CalEvent`. Concrete `Occurrence`s are computed on demand for whatever date range is on screen (`expandAll`). This mirrors iCalendar (`RRULE` + `EXDATE`), which keeps export lossless.

## Time: floating local date-times

All times are stored as strings like `2026-12-07T09:00`, with **no time zone and no UTC offset** (“floating” time in iCalendar terms).

**Why:** a work schedule is wall-clock time. A Monday 9:00 AM shift is 9:00 AM in March and in November, even though the UTC offset changes with daylight saving time. Storing UTC instants would make a weekly 9:00 shift show up at 8:00 or 10:00 after a DST change unless every calculation carried a time zone.

**How:** [`src/lib/dates.ts`](../src/lib/dates.ts) parses these strings with the local `Date` constructor and does arithmetic with local setters (`setDate`, `setMinutes`), which preserve wall-clock time across DST. All-day durations are counted in calendar days (via `Date.UTC` on the Y/M/D parts) so a “day” is never 23 or 25 hours.

**Trade-off:** if you travel across time zones, events stay at the same local clock time. For a single person's local job schedule, that is the desired behavior.

## Recurrence

[`src/lib/recurrence.ts`](../src/lib/recurrence.ts) implements the subset of RFC 5545 `RRULE` that the UI exposes, with the same semantics as Apple/Google/Outlook so exported events behave identically:

| Rule | Behavior |
|---|---|
| `COUNT` | Counts generated occurrences **before** `EXDATE`s are removed (RFC 5545 §3.8.5.1). Skipping one shift of a 10-shift series leaves 9. |
| `UNTIL` | Inclusive; stored as a date. Any occurrence on that day counts. |
| Monthly on 29–31 | Months without that day are skipped (not clamped to the 28th/30th). |
| Yearly on Feb 29 | Leap years only. |
| Weekly + interval > 1 | Weeks are counted from Sunday (`WKST=SU`), and the export writes `WKST=SU` so other apps agree. |

`occurrenceStarts()` is a generator that walks the series in order and stops at the requested range end, so expanding a never-ending daily rule ten years out is cheap and cannot loop forever (hard cap of 50,000 iterations).

## Editing repeating events

[`src/lib/editing.ts`](../src/lib/editing.ts) implements Google Calendar's three scopes as pure functions over the events array:

| Scope | Edit | Delete |
|---|---|---|
| **This event** | Add the occurrence to the series' `exdates`; create a new one-off event with the edited fields. | Add to `exdates`. |
| **This and following** | End the original series the day before (`UNTIL`), or shorten its `COUNT`; start a new series at the edited occurrence. A `COUNT` is split so the total stays the same. | End the series before this occurrence (or delete it if this is the first). |
| **All events** | Update the series. If the opened occurrence was moved (say, 9:00 → 8:00, or Mon → Tue), the whole series shifts by the same wall-clock amount, and weekly `BYDAY` and `exdates` shift with it. | Delete the series. |

If the user changed the repeat rule itself, “This event” isn't offered (it would silently drop the change). Every edit bumps `sequence` and `updatedAt`, which feed the iCalendar `SEQUENCE` and the “only changed events” export.

## Planning: overlaps, totals and free-time search

[`src/lib/planning.ts`](../src/lib/planning.ts):

- **`findConflicts`**: sort timed occurrences by start, then sweep; the inner loop stops as soon as the next start is past the current end. Touching events (one ends at 5:00, the next starts at 5:00) are not conflicts. Given the calendars, it applies `isRealConflict`: two jobs always conflict; any other pair conflicts only if both are in person. Whether an occurrence is remote comes from the event's `attendance`, falling back to its calendar's `remote` default (`isRemote`).
- **`totalsByCalendar`**: minutes and estimated earnings per calendar, with a per-rate breakdown.

### Pay

Jobs pay in different ways, so a calendar's `pay` is a small union ([`src/lib/pay.ts`](../src/lib/pay.ts)):

```ts
type PayPlan =
  | { type: 'rates'; rates: PayRate[] }                      // shift types
  | { type: 'stipend'; amount: number; period: 'month' | 'week' };
interface PayRate { id: string; name: string; amount: number; per: 'hour' | 'shift' }
```

- Each event may carry a `payRateId`. A missing or stale id (e.g. the rate was deleted) falls back to the first rate, so totals never silently drop a shift.
- Occurrences carry `payRateId` too, so "this event" exceptions can be paid differently from the rest of their series.
- A stipend doesn't depend on hours. It is spread evenly over the year (monthly × 12 ÷ 52 per week) and prorated to the period being totalled. The review also shows the effective hourly rate (weekly stipend ÷ hours worked).
- Older saved data with a single `hourlyRate` is migrated in `normalizeState` to a one-rate plan, so updates never require re-entering anything.
- **`findFreeSlot`**: build busy intervals (each padded by the buffer), merge them, and walk each day's window for the first gap that fits, snapping starts to 15 minutes and never earlier than *now*. An optional `preferDays` predicate is tried first, with a fallback pass over all days.
- **`autoScheduleChores`**: places chores one by one, adding each to the busy list, and prefers days that don't already have a chore from this batch, so laundry and groceries don't all land on Monday.
- **`commonTimes`**: most-used start/end pairs per calendar, used for the editor's one-tap “recent times” chips.

## Notifications

Constraint: **web pages can't run code or show notifications while closed**, except through the Push API, which needs a server to send pushes. The Notification Triggers API that would have allowed scheduled local notifications was abandoned by browsers.

ShiftSync is deliberately server-free (no accounts, no hosting cost, no personal data stored anywhere), so it uses two layers:

1. **In-app** ([`src/hooks/useReminders.ts`](../src/hooks/useReminders.ts), [`src/lib/notifications.ts`](../src/lib/notifications.ts)): every 30 s and whenever the tab becomes visible, `dueReminders(events, since, now)` returns reminders whose fire time falls in `(since, now]`. `since` is persisted, so each reminder fires once, and capped to 10 minutes back, so reopening the app doesn't flood you. Each one shows a toast, plus a system notification through the service worker (required for installed iOS/Android web apps) when enabled. Notification `tag`s deduplicate across open tabs.
2. **Native, via calendar export** ([`src/lib/ics.ts`](../src/lib/ics.ts)): every exported event carries its reminder as a `VALARM`, and each enabled check-in becomes a repeating event (`RRULE:FREQ=WEEKLY;INTERVAL=n;BYDAY=…;WKST=…`) with an alarm at its start. Once imported, the phone's calendar app delivers these with no dependency on ShiftSync.

**Check-ins** ([`src/lib/checkins.ts`](../src/lib/checkins.ts)) generalize the original fixed Sunday prompt: a list of `{ kind, days, time, everyWeeks, startDate, enabled }`. `isCheckInDay` handles every-N-weeks by counting whole weeks (using the user's week start) from `startDate`'s week, and the export writes the matching `WKST` so calendar apps count the same way. `useReminders` fires each due check-in at most once per day per device (fired ids are kept in `localStorage`), and `checkInMessage` builds the text: a “plan your week” check-in stays quiet once that week is planned, while schedule check-ins summarize the day with `agendaText`. Old data is migrated in `normalizeState`: the Sunday prompt becomes a check-in with id `sunday-planning`, whose export keeps the old UID so re-exporting updates instead of duplicating.

**Upgrade path:** a tiny serverless worker (e.g. a Cloudflare Worker with a cron trigger and Web Push) could add true push notifications without changing the data model. It's listed on the roadmap; it would require storing reminder times server-side.

## Calendar export (.ics)

- RFC 5545 `VCALENDAR` with `METHOD:PUBLISH`, CRLF line endings, text escaping (`\`, `;`, `,`, newlines) and **75-octet line folding that never splits a multi-byte UTF-8 character**.
- Floating `DTSTART`/`DTEND` to match the storage model. `UNTIL` matches `DTSTART`'s value type, as the RFC requires (`DATE` for all-day events, floating `DATE-TIME` otherwise).
- Stable `UID`s (`<event id>@shiftsync`) and `SEQUENCE` numbers, so calendar apps that honor updates can match re-imported events.
- The summary is prefixed with the calendar name (“Bike Shop: Repairs counter”) so events stay identifiable once mixed into one phone calendar.
- **Incremental export**: “only new and changed events” filters by `updatedAt > lastExportAt`.
- Limitation: a static file can't delete events from a calendar it was imported into. The UI explains this, and the recommended workflow (a dedicated “ShiftSync” calendar that can be dropped and re-imported) keeps it manageable. A hosted subscription feed would solve it but needs a server.

## State & persistence

[`src/state/useStore.ts`](../src/state/useStore.ts) holds the whole `AppState` in one `useState`:

- **Persistence:** saved to `localStorage` under `shiftsync:v1` after every change (only after onboarding, so a visitor who closes the welcome screen leaves nothing behind).
- **Validation:** everything read from storage or from an imported backup goes through `normalizeState` ([`src/lib/storage.ts`](../src/lib/storage.ts)), which drops malformed events, events on missing calendars, and bad recurrence values instead of crashing.
- **Cross-tab sync:** listens for `storage` events and adopts changes from other tabs.
- **Undo:** destructive actions (edit, delete, bulk add, restore) keep one snapshot; the toast's **Undo** button and ⌘Z/Ctrl+Z restore it.
- **Namespacing:** all keys start with `shiftsync:`. “Erase everything” removes only those keys, because every GitHub Pages site under one account shares an origin and therefore a `localStorage`.
- **Schema version:** `version: 1` is stored so future migrations have a hook.

## Sync between devices

Optional; enabled when the build has `VITE_SYNC_URL` set. Pieces:

| File | Role |
|---|---|
| [`src/lib/sync.ts`](../src/lib/sync.ts) | Pure logic: sync codes, key derivation, encryption, change tracking, merge. Unit-tested. |
| [`src/lib/syncApi.ts`](../src/lib/syncApi.ts) | `fetch` wrapper for the server's three endpoints. |
| [`src/state/useSync.ts`](../src/state/useSync.ts) | The engine: tracks local changes, pushes, polls, merges, applies. |
| [`worker/`](../worker) | The server: a Cloudflare Worker with one SQLite-backed Durable Object per sync space (free plan). |

**Codes and encryption.** A sync code is 20 Crockford-base32 characters (100 random bits). HKDF-SHA-256 derives two independent values from it: a 256-bit **space id** (the URL path on the server) and an **AES-GCM key**. Every upload is encrypted on the device, so the server only ever sees `{ rev, data: <base64 ciphertext> }`, and the code itself is never transmitted.

**Change tracking without touching the data model.** Sync keeps its own metadata in `localStorage` (`shiftsync:sync`): a timestamp per item (`cal:<id>`, `ev:<id>`, `settings`) and a tombstone per deleted item. The engine diffs the previous and next `AppState` after each change (`trackChanges`) to update them, so `useStore`, the editors and `normalizeState` don't know sync exists, and existing data needs no migration. Turning sync on stamps every existing item.

**Calendar order** is stored as an `order` number on each calendar (and `normalizeState` sorts by it), not as array position, so a reorder is an ordinary per-item change that merges like any edit.

**Merging.** `mergeDocs` picks, per item, the side with the most recent change; a tombstone beats an edit only if it's newer. Exact ties go to the server copy, so every device converges. Settings merge as one unit, except per-device fields (`notificationsEnabled`, `lastExportAt`). The result goes through `normalizeState`, which also drops events whose calendar was deleted elsewhere. Tombstones are kept for 180 days.

**Protocol.** The server is a compare-and-set register: `PUT {baseRev, data}` succeeds only if `baseRev` is still current (Durable Objects serialize requests per space, so this is race-free); otherwise it returns `409`, and the client fetches, merges and retries. `GET ?rev=N` answers `{unchanged: true}` when nothing changed, which keeps polling cheap.

**Timing.** Local changes push ~0.8 s after they happen. While the app is visible it polls every 5 s, and it syncs immediately on focus, `visibilitychange` and `online`. A page closed before pushing leaves `dirty: true` in the metadata and pushes on next launch. Polling (rather than WebSockets) was chosen because iOS suspends background web apps anyway and polling recovers trivially.

**Joining.** Joining from the welcome screen replaces the device's (empty) data with the space's. Joining from Settings merges, after dropping untouched starter calendars (`withoutPristineDefaults`) so they don't resurrect calendars the other device deleted. If the space has been deleted (*Turn off everywhere*), other devices notice the empty space on their next poll and unlink themselves, keeping their local copy.

**Server hygiene.** Payloads are capped at 1.8 MB, CORS allows only the configured origins (`ALLOWED_ORIGINS` in `wrangler.toml`), and an alarm deletes a space a year after its last write.

## UI layer

- **FullCalendar 6** renders the grids and handles drag/resize/select. ShiftSync feeds it pre-expanded occurrences (so recurrence semantics are ours, not the library's) and translates its callbacks into `editing.ts` calls, asking for a scope first when the event repeats.
- **Google Calendar–style details**: a popover anchored to the clicked event on desktop, a bottom sheet on phones.
- **Accessibility:** dialogs have `role="dialog"`, `aria-modal`, unique `aria-labelledby`, a focus trap, Escape to close and focus restore; icon buttons have labels; toasts are an `aria-live` region; text color on events is chosen by WCAG contrast (`textColorFor`); `prefers-reduced-motion` is respected.
- **Theming:** CSS custom properties with a `prefers-color-scheme: dark` palette; FullCalendar is themed through its `--fc-*` variables.
- **Mobile:** below 760 px the sidebar becomes a drawer, the week view becomes 3-day, dialogs become bottom sheets, a floating “+” appears, safe-area insets are respected, and inputs use 16 px text to prevent iOS zoom.

## PWA & offline

`vite-plugin-pwa` generates a Workbox service worker that precaches the built assets, plus a web app manifest.

**Updates** ([`src/lib/appUpdate.ts`](../src/lib/appUpdate.ts)): browsers only look for a new service worker on page load, and iOS resumes Home Screen apps from memory instead of reloading them, so an installed app could stay outdated for days. The app therefore calls `registration.update()` on every `visibilitychange` to visible and every 30 minutes. With `registerType: 'prompt'` a downloaded version waits until the app activates it: immediately if no dialog is open, otherwise when the app is hidden or the user taps *Update now*; the page reloads on `controllerchange`. `clientsClaim` keeps first-visit offline support. The version shown in Settings comes from `package.json` via `__APP_VERSION__`. Icons are generated by [`scripts/generate-icons.mjs`](../scripts/generate-icons.mjs), a dependency-free rasterizer and PNG encoder, so the icon design lives in code next to `public/favicon.svg`. iOS gets a full-bleed `apple-touch-icon` (iOS applies its own mask), and Android gets a separate maskable icon.

## Testing

```bash
npm test          # 96 tests, < 1 s
npm run typecheck # strict TS, noUncheckedIndexedAccess
```

- Unit tests live in [`src/lib/__tests__`](../src/lib/__tests__) and cover recurrence (intervals, COUNT vs EXDATE, UNTIL, month-end, leap years, DST, overnight shifts), series editing (all three scopes, count splitting, drag across weekdays), planning, `.ics` output (escaping, folding, RRULE/EXDATE/VALARM, incremental export), storage validation and backups, reminder timing, check-in schedules (days, intervals, next occurrence), messages and migration.
- **Tests run with `TZ=America/Denver`** (set in `vite.config.ts`), a zone that observes DST, and a guard test fails if that ever stops being true. Without it, DST bugs pass silently on CI machines running UTC.
- Sync was tested end-to-end with two isolated Chrome profiles against `wrangler dev`: linking from the welcome screen, live edits, simultaneous offline edits on both devices, calendar deletion, reload, and *Turn off everywhere* unlinking the other device.
- The UI was exercised end-to-end in Chrome (desktop, iPhone viewport, dark mode) during development: onboarding, create/persist/validate, delete-one + undo, views, search, planner, export file contents, and no console errors.

## Deployment

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on every push and PR: `npm ci` → typecheck → tests → build. On `main`, the build (with `BASE_PATH=/<repo>/`) is uploaded and deployed to **GitHub Pages**. Vite's `base` is driven by `BASE_PATH`, so local dev serves from `/`. The repository variable `SYNC_URL` is passed to the build as `VITE_SYNC_URL`.

The sync server is deployed separately from [`worker/`](../worker): `npm install`, `npx wrangler login`, `npx wrangler deploy`. Then set `SYNC_URL` (Settings → Secrets and variables → Actions → Variables) to the printed `*.workers.dev` URL and re-run the workflow.

## Known limitations

- Sync merges per item (a whole event or calendar), not per field: if the same shift is edited on two offline devices, the later edit replaces the earlier one entirely.
- Sync relies on device clocks to order edits; a device whose clock is far off could win or lose conflicts it shouldn't.
- Notifications from the app itself require it to be open; closed-app reminders depend on the calendar export.
- `.ics` re-imports can't remove events; use a dedicated phone calendar and re-import for a clean refresh.
- No import of external calendars yet (planned).
- Recurrence supports the rules the UI offers; exotic RRULEs (e.g. “2nd Tuesday of the month”) aren't modeled yet.
- The `npm audit` advisories at the time of writing are in `workbox-build`'s dependencies, which only run at build time and aren't shipped to the browser.
