# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.6.1] - 2026-12-08

### Fixed
- **The installed app now updates reliably on iPhone.** iOS resumes Home Screen apps instead of reloading them, so updates could be missed for days. ShiftSync now checks for a new version every time you return to it (and every 30 minutes while open) and installs it right away, or when you leave the app if you're in the middle of something.

### Added
- **Settings → Data → App version** shows the version you're running, with a **Check for updates** button.

## [1.6.0] - 2026-12-08

### Added
- **Remote or in person for personal calendars too**, and **per event**: the event editor has a **Where** setting (calendar default / In person / Remote), shown in event details. This also lets one shift of a remote job be in person, or vice versa.
- 4 new unit tests (96 total).

### Changed
- Overlap rule: two jobs always conflict; any other overlap is flagged only when both events are in person. So a remote personal event (an online class, a Zoom call) can now overlap an in-person shift. Existing behavior for remote jobs is unchanged.
- The sidebar tags remote personal calendars as **remote** and remote jobs as **remote job**.

## [1.5.0] - 2026-12-08

### Added
- **Add jobs and personal calendars anytime**, from the sidebar (**+ Add a job or calendar**), **Settings → Calendars** (**Add job** / **Add personal calendar**), or **+ New calendar…** in the event editor (the new calendar is selected for that event).
- The add form sets everything up front: Job or Personal, name, color (swatches or any custom color), and for jobs, work location and full pay options.
- **Reorder calendars** with ▲▼ in **Settings → Calendars**. The order syncs between devices.
- 3 new unit tests (92 total).

### Changed
- New calendars get the first color not already in use.

## [1.4.0] - 2026-12-08

### Added
- **Check-ins** replace the fixed Sunday prompt. In **Settings → Reminders**, add as many as you like (or none): *Plan my week*, *Today’s schedule* or *Tomorrow’s schedule*, on any days of the week, at any time, every 1, 2, 3 or 4 weeks. Each shows when it fires next.
- Schedule check-ins show a summary of the day (hours of work and the first few events) with a **View** button.
- Calendar export includes check-ins as repeating alarms.
- 10 new unit tests (89 total).

### Changed
- Your existing Sunday prompt becomes a *Plan my week* check-in with the same time and on/off setting, so nothing needs re-entering. The planning banner now appears on whichever days you have a *Plan my week* check-in.

## [1.3.0] - 2026-12-08

### Added
- **Remote jobs.** Each job has a **Work location** (In person / Remote) in **Settings → Calendars**. A remote shift can overlap personal events and errands without being flagged as an overlap; overlapping another job is still flagged. Remote jobs show a "remote" tag in the sidebar.
- 2 new unit tests (79 total).

## [1.2.0] - 2026-12-07

### Added
- **Sync between devices.** Turn on sync in **Settings → Sync** to get a private sync code, enter it on your other devices, and they share one schedule. Changes appear within seconds, ShiftSync keeps working offline and catches up later, and edits made to different events on two offline devices are both kept.
- **End-to-end encryption.** Synced data is encrypted on the device with a key derived from the sync code; the server stores only ciphertext and never sees the code.
- Link a new device straight from the welcome screen, a sync status line in the sidebar, and Copy/Share buttons for the code.
- `worker/`: the sync server, a Cloudflare Worker with one Durable Object per sync space (free plan).
- 14 new unit tests (77 total).

### Changed
- Turning on sync needs no data migration: sync keeps its own metadata alongside your existing data.

### Fixed
- The Settings sheet no longer gets wider than the screen on phones; the tab row scrolls instead.

## [1.1.0] - 2026-12-07

### Added
- **Pay plans per job.** A job can have several named pay rates (e.g. "Tutoring" $21/hr and "Test prep" $31/hr), each per hour or a flat amount per shift, or a fixed **stipend** per month or week.
- A **Pay rate** picker in the event editor (when a job has more than one rate) with a live "≈ $X this shift" estimate; pay is shown in event details.
- The weekly review breaks earnings down by rate and shows a stipend's weekly value and effective hourly rate.
- 5 new unit tests (63 total).

### Changed
- The single `hourlyRate` on a calendar is replaced by `pay`. Existing data is migrated automatically on load (the old rate becomes a "Standard" hourly rate), so nothing needs to be re-entered.

### Fixed
- Pressing <kbd>e</kbd> on an open event no longer types an extra "e" into the editor's title.

## [1.0.0] - 2026-12-06

### Added
- Google Calendar–style app with day, 3-day, week, month and schedule views; click/drag to create, drag to move/resize.
- Color-coded calendars for three jobs plus Personal and Errands; show/hide and "show only".
- Event editor with recent-time chips per job, all-day and overnight events, location and notes.
- Repeating events (daily/weekly/monthly/yearly, intervals, weekdays, end by date or count) with RFC 5545 semantics.
- Edit, move and delete repeating events by "this", "this and following", or "all events".
- Overlap detection and highlighting; weekly hours and estimated pay per job.
- Sunday planner: shifts (add / copy last week) → errands auto-scheduled into free time → review.
- Sunday banner and prompt; in-app reminders with system notifications while open.
- `.ics` export with alarms, a weekly "Plan your week" alarm, and incremental (changed-only) export; Share sheet support.
- Search, keyboard shortcuts, undo, dark mode, mobile layout, installable offline PWA.
- Local-only storage with validation, cross-tab sync, JSON backup/restore, and sample data.
- 58 unit tests (run in a DST time zone), GitHub Actions CI and GitHub Pages deployment.
