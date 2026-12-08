<div align="center">

<img src="public/favicon.svg" width="72" height="72" alt="ShiftSync logo">

# ShiftSync

**One calendar for all your jobs, errands and life, with a Sunday planning routine and iPhone reminders.**

[![CI & Deploy](https://github.com/charliewrede/shiftsync/actions/workflows/ci.yml/badge.svg)](https://github.com/charliewrede/shiftsync/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

### [**Open the live app →**](https://charliewrede.github.io/shiftsync/)

<sub>No sign-up. Click <b>“Explore with sample data”</b> to try it instantly.</sub>

<br>

<img src="docs/screenshots/week.png" alt="ShiftSync week view with three color-coded jobs, weekly hours and pay in the sidebar, and an overlap warning" width="100%">

</div>

---

## Why I built this

Juggling three part-time jobs means three separate schedules, none of which live in the same place, and that makes double-bookings and forgotten groceries easy. ShiftSync puts everything in **one Google Calendar–style view**. It **warns me when shifts overlap**, **nudges me on my schedule** (Sunday planning, a morning look at the day, whatever I set up), **finds time for laundry and groceries** around my shifts, and **sends everything to my iPhone's calendar** so I get reminders even when the app is closed.

## Features

| | |
|---|---|
| 🗓️ **Familiar calendar** | Day, 3-day, week, month and schedule views. Click or drag to create, drag to move, drag the edge to resize. Mini-month navigator, search, keyboard shortcuts. |
| 💼 **All your jobs in one place** | Add as many jobs and personal calendars as you like, each with its own name, color (any color), order, work location and pay. Show/hide any of them; double-click one to show only it. |
| 🔁 **Repeating shifts** | Daily / weekly / monthly / yearly, every *N* weeks, specific weekdays, ending never / on a date / after *N* times. Edit or delete **this event**, **this and following**, or **all events**, just like Google Calendar. |
| ⚠️ **Overlap warnings** | Double-booked shifts are outlined in red, listed in the sidebar, and flagged in the planner. Mark calendars or single events **remote** or **in person**: two jobs always conflict, but anything else only conflicts when both are in person (an online class during a shift is fine). |
| 💵 **Hours & pay** | Weekly hours per job and estimated earnings. Each job can have **several pay rates** (e.g. $21/hr for tutoring, $31/hr for test prep), **flat per-shift pay**, or a **monthly stipend**. Pick the rate per shift and see the breakdown in the weekly review. |
| ✨ **Sunday planner** | A 3-step weekly routine: **Shifts** (add or copy last week's) → **Errands** (auto-fit laundry, groceries, etc. into free time) → **Review** (hours, pay, overlaps, export). |
| 🔔 **Reminders & check-ins** | Per-event reminders, plus **check-ins** you schedule yourself: “plan my week”, today’s or tomorrow’s schedule, on any days, at any time, every 1–4 weeks. Delivered while the app is open, and as **phone-native alarms** via calendar export (see [how notifications work](#how-notifications-work)). |
| 🔄 **Sync across devices** | Link your iPhone and computer with a private sync code: no account. Changes show up in seconds, work offline, and are **end-to-end encrypted**. |
| 📱 **Works great on iPhone** | Installable to the Home Screen, works offline, and uses bottom sheets, a drawer and a floating “+” button on small screens. |
| 🌙 **Dark mode** | Follows your system setting. |
| 🔒 **Private by design** | No account, no tracking. Without sync, your schedule never leaves your device. With sync, the server only stores data encrypted on your device. |

<table>
<tr>
<td width="62%"><img src="docs/screenshots/planner-errands.png" alt="Sunday planner, errands step: laundry and groceries placed into free time between shifts"></td>
<td width="38%"><img src="docs/screenshots/iphone.png" alt="ShiftSync on iPhone in 3-day view"></td>
</tr>
<tr>
<td><sub>The Sunday planner fits errands into free time, keeping a buffer around shifts.</sub></td>
<td><sub>3-day view on iPhone.</sub></td>
</tr>
</table>

More screenshots: [event details](docs/screenshots/event-details.png) · [month](docs/screenshots/month.png) · [weekly review](docs/screenshots/planner-review.png) · [export to iPhone](docs/screenshots/export.png) · [iPhone event sheet](docs/screenshots/iphone-event.png) · [dark mode](docs/screenshots/dark.png)

## How notifications work

A website can't send notifications while it's closed unless it has a push server, and ShiftSync deliberately has none. Instead it uses two layers:

1. **While ShiftSync is open**, it checks every 30 seconds and shows a system notification and an in-app toast for each reminder.
2. **For reminders any time**, use **Send to iPhone Calendar**. It creates a standard `.ics` file where every event carries its reminder as an alarm, plus your **check-ins** (for example *“Plan your week”* on Sundays, or a weekday-morning schedule check) as repeating alarms. Add it to Apple Calendar once, and **your iPhone delivers the alerts natively**, even when ShiftSync is closed or offline.

Details and trade-offs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#notifications).

## Getting started

### Use it

Open **<https://charliewrede.github.io/shiftsync/>**. On iPhone, tap **Share → Add to Home Screen** to install it like an app; on a Mac, use Safari's **File → Add to Dock**. Then turn on **Settings → Sync** to keep them in sync. The [User Guide](docs/USER_GUIDE.md) walks through setup, the Sunday planner, and getting reminders on your phone.

### Run it locally

Requires **Node 22+** and **npm 11+** (Node 24 includes both; see `.nvmrc`).

```bash
git clone https://github.com/charliewrede/shiftsync.git
cd shiftsync
npm install
npm run dev          # http://localhost:5173
```

| Script | What it does |
|---|---|
| `npm run dev` | Start the dev server with hot reload |
| `npm test` | Run the unit tests (Vitest) |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build` | Typecheck and build the production app into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run icons` | Regenerate the PNG app icons from code |

#### Sync server (optional)

Sync needs the tiny Cloudflare Worker in [`worker/`](worker) (free plan):

```bash
cd worker
npm install
npx wrangler login         # free Cloudflare account
npx wrangler deploy        # prints https://shiftsync-sync.<you>.workers.dev
```

Then build the app with `VITE_SYNC_URL` set to that URL (for GitHub Pages, set the repository variable `SYNC_URL`). Add your site's origin to `ALLOWED_ORIGINS` in `worker/wrangler.toml`. For local development, run `npx wrangler dev` in `worker/` and start the app with `VITE_SYNC_URL=http://127.0.0.1:8787 npm run dev`.

## Tech stack

- **React 19 + TypeScript (strict)**, bundled with **Vite**
- **FullCalendar 6** for the day/week/month/list grids and drag-and-drop
- **Custom domain logic** (no date library): recurrence expansion, conflict detection, free-time search, iCalendar export
- **vite-plugin-pwa / Workbox** for offline support and home-screen install
- **Cloudflare Workers + Durable Objects** for optional end-to-end encrypted sync (Web Crypto AES-GCM, HKDF)
- **Vitest** with 96 unit tests, run in a daylight-saving time zone so DST edge cases are exercised
- **GitHub Actions** for CI (typecheck → test → build) and automatic deploys to **GitHub Pages**

## Project structure

```
src/
├── lib/                  # Pure, framework-free logic (fully unit-tested)
│   ├── types.ts          #   Data model
│   ├── dates.ts          #   Floating local date-time helpers
│   ├── recurrence.ts     #   RFC 5545 recurrence expansion
│   ├── editing.ts        #   Create / edit / delete with "this / following / all"
│   ├── planning.ts       #   Overlaps, weekly totals, free-slot search, chore scheduling
│   ├── pay.ts            #   Pay rates, per-shift pay, stipends
│   ├── ics.ts            #   iCalendar (.ics) export with alarms
│   ├── notifications.ts  #   Reminder timing + browser notification wrapper
│   ├── checkins.ts       #   Check-in schedules, messages and daily summaries
│   ├── storage.ts        #   localStorage persistence, validation, backups
│   ├── sync.ts           #   Sync codes, encryption, change tracking, merge
│   ├── syncApi.ts        #   Sync server client
│   ├── sample.ts         #   Demo data
│   └── __tests__/        #   Vitest suites
├── state/useStore.ts     # App state, persistence, cross-tab sync, undo
├── state/useSync.ts      # Device sync engine (push, poll, merge)
├── hooks/                # useReminders, useMediaQuery
├── components/           # Header, Sidebar, EventEditor, SundayPlanner, ExportDialog, …
├── App.tsx               # Wires FullCalendar, dialogs, shortcuts together
└── styles.css            # Google Calendar–inspired theme, dark mode, mobile layout
worker/                   # Optional sync server (Cloudflare Worker + Durable Objects)
```

Design decisions (floating local time, RFC 5545 semantics, why no backend, and so on) are written up in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Privacy

ShiftSync stores data in your browser's `localStorage` on your own device: no analytics, no cookies, no tracking. If you turn on sync, your schedule is encrypted on the device (AES-GCM, with a key derived from your sync code) before it's sent to the sync server, which can't read it; the code itself is never sent. Without sync, nothing leaves your device. Backup and `.ics` files are git-ignored so they can't be committed by accident.

## Roadmap

- [ ] Import `.ics` files / subscribe to calendar feeds from scheduling apps (When I Work, Homebase, 7shifts)
- [ ] Optional push notifications via a tiny serverless worker
- [x] Optional encrypted sync between devices
- [ ] Mileage/tips tracking per job
- [ ] Shift swap notes and coworker contacts

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
