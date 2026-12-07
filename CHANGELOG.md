# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
